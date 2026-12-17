<?php
declare(strict_types=1);

namespace TeochewShowcase\Services;

use InvalidArgumentException;

final class FaceRecognitionService
{
    /** @var list<int> */
    public const ALLOWED_DIMS = [64, 128];

    public const FACENET_CLUSTER_THRESHOLD = 0.90;
    public const FACENET_CENTERED_CLUSTER_THRESHOLD = 0.54;
    public const FACENET_SEARCH_THRESHOLD = 0.905;
    public const FACENET_CENTERED_SEARCH_THRESHOLD = 0.55;
    public const LEGACY_CLUSTER_THRESHOLD = 0.78;
    public const LEGACY_SEARCH_THRESHOLD = 0.80;

    /**
     * @param array<int, mixed> $raw
     * @return list<float>
     */
    public function normalizeDescriptor(array $raw): array
    {
        if (!in_array(count($raw), self::ALLOWED_DIMS, true)) {
            throw new InvalidArgumentException('Face descriptor must be 64 or 128 dimensions.');
        }
        $vec = [];
        $normSq = 0.0;
        foreach ($raw as $v) {
            if (!is_numeric($v)) {
                throw new InvalidArgumentException('Face descriptor contains non-numeric values.');
            }
            $f = (float)$v;
            $vec[] = $f;
            $normSq += $f * $f;
        }
        $norm = sqrt($normSq);
        if ($norm < 1e-6) {
            throw new InvalidArgumentException('Face descriptor norm is too small.');
        }
        return array_map(static fn(float $x): float => round($x / $norm, 6), $vec);
    }

    /**
     * @param list<float> $a
     * @param list<float> $b
     */
    public function cosineSimilarity(array $a, array $b): float
    {
        $n = count($a);
        if ($n === 0 || $n !== count($b)) {
            return 0.0;
        }
        $dot = 0.0;
        $na = 0.0;
        $nb = 0.0;
        for ($i = 0; $i < $n; $i++) {
            $dot += $a[$i] * $b[$i];
            $na += $a[$i] * $a[$i];
            $nb += $b[$i] * $b[$i];
        }
        $denom = sqrt($na) * sqrt($nb);
        return $denom < 1e-9 ? 0.0 : round($dot / $denom, 4);
    }

    /**
     * @param list<list<float>> $vectors
     * @return list<float>|null
     */
    public function computeMeanVector(array $vectors): ?array
    {
        $count = count($vectors);
        if ($count < 4) {
            return null;
        }
        $dim = count($vectors[0]);
        if ($dim === 0) {
            return null;
        }
        $sum = array_fill(0, $dim, 0.0);
        $valid = 0;
        foreach ($vectors as $v) {
            if (count($v) !== $dim) {
                continue;
            }
            for ($i = 0; $i < $dim; $i++) {
                $sum[$i] += $v[$i];
            }
            $valid++;
        }
        if ($valid < 4) {
            return null;
        }
        return array_map(static fn(float $s): float => $s / $valid, $sum);
    }

    /**
     * @param list<float> $a
     * @param list<float> $b
     * @param list<float> $mean
     */
    public function centeredCosineSimilarity(array $a, array $b, array $mean): float
    {
        $n = count($a);
        if ($n === 0 || $n !== count($b) || $n !== count($mean)) {
            return 0.0;
        }
        $dot = 0.0;
        $na = 0.0;
        $nb = 0.0;
        for ($i = 0; $i < $n; $i++) {
            $xa = $a[$i] - $mean[$i];
            $xb = $b[$i] - $mean[$i];
            $dot += $xa * $xb;
            $na += $xa * $xa;
            $nb += $xb * $xb;
        }
        $denom = sqrt($na) * sqrt($nb);
        return $denom < 1e-9 ? 0.0 : round($dot / $denom, 4);
    }

    /**
     * @param list<float> $centroid
     * @param list<float> $newVec
     * @return list<float>
     */
    public function updateCentroid(array $centroid, array $newVec, int $existingCount): array
    {
        $n = count($centroid);
        if ($n !== count($newVec) || $existingCount <= 0) {
            return $this->normalizeDescriptor($newVec);
        }
        $blended = [];
        $total = $existingCount + 1;
        for ($i = 0; $i < $n; $i++) {
            $blended[] = (($centroid[$i] * $existingCount) + $newVec[$i]) / $total;
        }
        return $this->normalizeDescriptor($blended);
    }

    /**
     * @param list<float> $vec
     * @param list<array{id:int,centroid:list<float>,vector_dim:int,face_count:int}> $clusters
     * @param list<float>|null $meanVec
     */
    public function findMatchingClusterId(array $vec, array $clusters, ?array $meanVec = null): ?int
    {
        $dim = count($vec);
        $rawThreshold = $dim === 128 ? self::FACENET_CLUSTER_THRESHOLD : self::LEGACY_CLUSTER_THRESHOLD;
        $bestId = null;
        $bestScore = -1.0;

        foreach ($clusters as $c) {
            if ((int)$c['vector_dim'] !== $dim) {
                continue;
            }
            $rawSim = $this->cosineSimilarity($vec, $c['centroid']);
            if ($rawSim < $rawThreshold) {
                continue;
            }
            if ($dim === 128 && $meanVec !== null) {
                $cenSim = $this->centeredCosineSimilarity($vec, $c['centroid'], $meanVec);
                if ($cenSim < self::FACENET_CENTERED_CLUSTER_THRESHOLD) {
                    continue;
                }
                $rankScore = $cenSim;
            } else {
                $rankScore = $rawSim;
            }
            if ($rankScore > $bestScore) {
                $bestScore = $rankScore;
                $bestId = (int)$c['id'];
            }
        }
        return $bestId;
    }

    public function isSearchMatch(float $rawSim, ?float $centeredSim, int $dim): bool
    {
        if ($dim === 128) {
            if ($rawSim < self::FACENET_SEARCH_THRESHOLD) {
                return false;
            }
            if ($centeredSim !== null && $centeredSim < self::FACENET_CENTERED_SEARCH_THRESHOLD) {
                return false;
            }
            return true;
        }
        return $rawSim >= self::LEGACY_SEARCH_THRESHOLD;
    }
}
