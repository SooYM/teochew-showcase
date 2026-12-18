<?php
declare(strict_types=1);

namespace Teochew\Services;

use InvalidArgumentException;

final class FaceRecognitionService
{
    public const VECTOR_DIM = 64;
    /** @var list<int> */
    public const ALLOWED_DIMS = [64, 128];

    /** Legacy 64-dim histogram thresholds */
    public const MATCH_THRESHOLD = 0.86;
    public const CLUSTER_THRESHOLD = 0.78;

    /**
     * Calibrated 128-dim FaceNet ResNet-34 thresholds (dual raw + mean-centered cosine).
     * Mean-centering subtracts the shared 128-dim face mean vector, dropping unrelated faces
     * from ~0.88 raw cosine down to ~0.07 centered cosine (10x identity separation).
     */
    public const FACENET_MATCH_THRESHOLD = 0.935;
    public const FACENET_CENTERED_MATCH_THRESHOLD = 0.62;
    public const FACENET_GALLERY_THRESHOLD = 0.915;
    public const FACENET_CENTERED_GALLERY_THRESHOLD = 0.56;
    public const FACENET_CLUSTER_THRESHOLD = 0.91;
    public const FACENET_CENTERED_CLUSTER_THRESHOLD = 0.58;
    /** Minimum top-1 vs top-2 margin to reject ambiguous lookalikes unless top-1 >= FACENET_HIGH_CONFIDENCE */
    public const FACENET_MIN_MARGIN = 0.015;
    public const FACENET_CENTERED_MIN_MARGIN = 0.06;
    public const FACENET_HIGH_CONFIDENCE = 0.968;

    /**
     * Validates and L2-normalizes a 64-dim or 128-dim facial descriptor vector.
     *
     * @param array<int, mixed> $raw
     * @return list<float>
     */
    public function normalizeDescriptor(array $raw): array
    {
        if (!in_array(count($raw), self::ALLOWED_DIMS, true)) {
            throw new InvalidArgumentException('人脸特征向量维度无效，须为 64 或 128 维');
        }
        $vec = [];
        $normSq = 0.0;
        foreach ($raw as $v) {
            if (!is_numeric($v)) {
                throw new InvalidArgumentException('人脸特征向量包含非数字项');
            }
            $f = (float)$v;
            $vec[] = $f;
            $normSq += $f * $f;
        }
        $norm = sqrt($normSq);
        if ($norm < 1e-6) {
            throw new InvalidArgumentException('人脸图像特征强度不足，请正对光线重新拍摄');
        }
        return array_map(static fn(float $x): float => round($x / $norm, 6), $vec);
    }

    public function matchThresholdForDim(int $dim, string $mode = 'checkin'): float
    {
        if ($dim === 128) {
            return match ($mode) {
                'gallery' => self::FACENET_GALLERY_THRESHOLD,
                'cluster' => self::FACENET_CLUSTER_THRESHOLD,
                default => self::FACENET_MATCH_THRESHOLD,
            };
        }
        return match ($mode) {
            'gallery' => 0.80,
            'cluster' => self::CLUSTER_THRESHOLD,
            default => self::MATCH_THRESHOLD,
        };
    }

    /**
     * @param list<float> $a
     * @param list<float> $b
     */
    public function cosineSimilarity(array $a, array $b): float
    {
        if (count($a) !== count($b) || count($a) === 0) {
            return 0.0;
        }
        $dot = 0.0;
        $na = 0.0;
        $nb = 0.0;
        $n = count($a);
        for ($i = 0; $i < $n; $i++) {
            $dot += $a[$i] * $b[$i];
            $na += $a[$i] * $a[$i];
            $nb += $b[$i] * $b[$i];
        }
        $denom = sqrt($na) * sqrt($nb);
        if ($denom < 1e-9) {
            return 0.0;
        }
        return round($dot / $denom, 4);
    }

    /**
     * Computes the element-wise mean vector for a pool of same-dimension vectors.
     * Used for mean-centered cosine similarity to remove FaceNet's shared non-zero mean bias.
     *
     * @param list<list<float>> $vectors
     * @return list<float>|null
     */
    public function computeMeanVector(array $vectors): ?array
    {
        $count = count($vectors);
        if ($count < 6) {
            return null;
        }
        $dim = count($vectors[0]);
        if ($dim === 0) {
            return null;
        }
        $sum = array_fill(0, $dim, 0.0);
        foreach ($vectors as $v) {
            if (count($v) !== $dim) {
                continue;
            }
            for ($i = 0; $i < $dim; $i++) {
                $sum[$i] += $v[$i];
            }
        }
        return array_map(static fn(float $s): float => $s / $count, $sum);
    }

    /**
     * Mean-centered cosine similarity: subtracts the dataset mean face vector before cosine.
     * Dramatically increases separation between same-person vs different-person FaceNet descriptors.
     *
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
        if ($denom < 1e-9) {
            return 0.0;
        }
        return round($dot / $denom, 4);
    }

    /**
     * @param list<float> $a
     * @param list<float> $b
     */
    public function euclideanDistance(array $a, array $b): float
    {
        if (count($a) !== count($b) || count($a) === 0) {
            return 2.0;
        }
        $sumSq = 0.0;
        $n = count($a);
        for ($i = 0; $i < $n; $i++) {
            $diff = $a[$i] - $b[$i];
            $sumSq += $diff * $diff;
        }
        return round(sqrt($sumSq), 4);
    }

    /**
     * Matches a live face descriptor against enrolled candidates with dimension-aware threshold
     * and top-1 vs top-2 ambiguity margin guard.
     *
     * @param list<float> $liveVec
     * @param list<array<string, mixed>> $candidates Each has descriptor_json, name, code, ...
     * @return array{
     *     matched: bool,
     *     best: ?array<string, mixed>,
     *     best_score: float,
     *     second_score: float,
     *     threshold: float,
     *     reason: string
     * }
     */
    public function matchBestCandidate(array $liveVec, array $candidates): array
    {
        $dim = count($liveVec);
        $threshold = $this->matchThresholdForDim($dim, 'checkin');

        $decodedList = [];
        $allVecs = [];
        foreach ($candidates as $cand) {
            $enrolledVec = json_decode((string)($cand['descriptor_json'] ?? ''), true);
            if (!is_array($enrolledVec) || count($enrolledVec) !== $dim) {
                continue;
            }
            $vecF = array_map(static fn($x): float => (float)$x, $enrolledVec);
            $decodedList[] = ['cand' => $cand, 'vec' => $vecF];
            $allVecs[] = $vecF;
        }

        if ($decodedList === []) {
            return [
                'matched' => false,
                'best' => null,
                'best_score' => 0.0,
                'second_score' => 0.0,
                'threshold' => $threshold,
                'reason' => 'no_compatible_candidates',
            ];
        }

        $meanVec = $dim === 128 ? $this->computeMeanVector($allVecs) : null;
        $scored = [];
        foreach ($decodedList as $item) {
            $rawSim = $this->cosineSimilarity($liveVec, $item['vec']);
            $cenSim = $meanVec !== null ? $this->centeredCosineSimilarity($liveVec, $item['vec'], $meanVec) : $rawSim;
            $scored[] = ['cand' => $item['cand'], 'sim' => $rawSim, 'centered' => $cenSim];
        }

        usort($scored, static function (array $a, array $b) use ($meanVec): int {
            if ($meanVec !== null) {
                $cmp = $b['centered'] <=> $a['centered'];
                if ($cmp !== 0) {
                    return $cmp;
                }
            }
            return $b['sim'] <=> $a['sim'];
        });

        $best = $scored[0]['cand'];
        $bestScore = $scored[0]['sim'];
        $bestCentered = $scored[0]['centered'];
        $bestIdentityKey = mb_strtolower(trim((string)($best['name'] ?? ''))) . '|' . mb_strtolower(trim((string)($best['affiliate'] ?? '')));

        // Find highest-scoring DIFFERENT person for ambiguity margin check
        $secondScore = 0.0;
        $secondCentered = -1.0;
        for ($i = 1; $i < count($scored); $i++) {
            $c = $scored[$i]['cand'];
            $key = mb_strtolower(trim((string)($c['name'] ?? ''))) . '|' . mb_strtolower(trim((string)($c['affiliate'] ?? '')));
            if ($key !== $bestIdentityKey) {
                $secondScore = $scored[$i]['sim'];
                $secondCentered = $scored[$i]['centered'];
                break;
            }
        }

        if ($bestScore < $threshold || ($meanVec !== null && $bestCentered < self::FACENET_CENTERED_MATCH_THRESHOLD)) {
            return [
                'matched' => false,
                'best' => $best,
                'best_score' => $bestScore,
                'second_score' => $secondScore,
                'threshold' => $threshold,
                'reason' => 'below_threshold',
            ];
        }

        $ambiguousRaw = $secondScore > 0.0 && ($bestScore - $secondScore) < self::FACENET_MIN_MARGIN;
        $ambiguousCentered = $meanVec !== null && $secondCentered > 0.0 && ($bestCentered - $secondCentered) < self::FACENET_CENTERED_MIN_MARGIN;
        if (
            $dim === 128 &&
            (
                ($ambiguousCentered && $bestCentered < 0.95) ||
                ($bestScore < self::FACENET_HIGH_CONFIDENCE && $ambiguousRaw)
            )
        ) {
            return [
                'matched' => false,
                'best' => $best,
                'best_score' => $bestScore,
                'second_score' => $secondScore,
                'threshold' => $threshold,
                'reason' => 'ambiguous_match',
            ];
        }

        return [
            'matched' => true,
            'best' => $best,
            'best_score' => $bestScore,
            'second_score' => $secondScore,
            'threshold' => $threshold,
            'reason' => 'ok',
        ];
    }

    /**
     * Groups detected event-photo faces into person clusters via L2-normalized centroid cosine similarity,
     * and auto-labels clusters matching enrolled members or delegates.
     *
     * @param list<array<string, mixed>> $faceRows Rows from event_photo_faces (photo_id, descriptor_json, bbox_json)
     * @param list<array{name: string, affiliate: string, vector: list<float>}> $knownIdentities
     * @return list<array<string, mixed>>
     */
    public function clusterFaces(
        array $faceRows,
        array $knownIdentities = [],
        float $threshold = self::CLUSTER_THRESHOLD
    ): array {
        // Precompute 128-dim dataset mean face vector for mean-centered cosine separation
        $vecs128 = [];
        foreach ($faceRows as $r) {
            $v = json_decode((string)($r['descriptor_json'] ?? ''), true);
            if (is_array($v) && count($v) === 128) {
                $vecs128[] = array_map(static fn($x): float => (float)$x, $v);
            }
        }
        $mean128 = $this->computeMeanVector($vecs128);

        /** @var list<array{centroid: list<float>, count: int, photo_ids: array<int, true>, sample_photo_id: int, sample_bbox: ?array<string, mixed>, sample_area: float, photo_bboxes: array<string, list<array<string, mixed>>>}> */
        $clusters = [];

        foreach ($faceRows as $row) {
            $pid = (int)($row['photo_id'] ?? 0);
            $vec = json_decode((string)($row['descriptor_json'] ?? ''), true);
            if ($pid <= 0 || !is_array($vec) || !in_array(count($vec), self::ALLOWED_DIMS, true)) {
                continue;
            }
            $dim = count($vec);
            $vecF = array_map(static fn($x): float => (float)$x, $vec);
            $effectiveThreshold = $dim === 128 ? self::FACENET_CLUSTER_THRESHOLD : $threshold;
            $bbox = json_decode((string)($row['box_json'] ?? $row['bbox_json'] ?? ''), true);
            $bboxArr = is_array($bbox) ? $bbox : null;
            $bw = $bboxArr !== null ? (float)($bboxArr['width'] ?? $bboxArr['w'] ?? 0) : 0.0;
            $bh = $bboxArr !== null ? (float)($bboxArr['height'] ?? $bboxArr['h'] ?? 0) : 0.0;
            $bboxArea = $bw * $bh;

            // Keep all detected group-photo delegates; slightly stricter merge for tiny faces (< 28px)
            $centeredThresh = self::FACENET_CENTERED_CLUSTER_THRESHOLD;
            if ($dim === 128 && $bw > 0 && $bh > 0 && ($bw < 28.0 || $bh < 28.0)) {
                $effectiveThreshold = 0.93;
                $centeredThresh = 0.64;
            }

            $bestIdx = -1;
            $bestRank = -1.0;
            foreach ($clusters as $idx => $cl) {
                if (count($cl['centroid']) !== $dim) {
                    continue;
                }
                // Never merge two faces from the same photo into one person cluster
                if (isset($cl['photo_ids'][$pid])) {
                    continue;
                }
                $sim = $this->cosineSimilarity($vecF, $cl['centroid']);
                if ($sim < $effectiveThreshold) {
                    continue;
                }
                if ($dim === 128 && $mean128 !== null) {
                    $cen = $this->centeredCosineSimilarity($vecF, $cl['centroid'], $mean128);
                    if ($cen < $centeredThresh) {
                        continue;
                    }
                    if ($cen > $bestRank) {
                        $bestRank = $cen;
                        $bestIdx = $idx;
                    }
                } elseif ($sim > $bestRank) {
                    $bestRank = $sim;
                    $bestIdx = $idx;
                }
            }

            if ($bestIdx >= 0) {
                $cl = &$clusters[$bestIdx];
                $n = $cl['count'];
                $nextCentroid = [];
                $normSq = 0.0;
                for ($i = 0; $i < $dim; $i++) {
                    $v = ($cl['centroid'][$i] * $n + (float)$vec[$i]) / ($n + 1);
                    $nextCentroid[] = $v;
                    $normSq += $v * $v;
                }
                $norm = sqrt($normSq) ?: 1.0;
                $cl['centroid'] = array_map(static fn(float $x): float => round($x / $norm, 6), $nextCentroid);
                $cl['count'] = $n + 1;
                $cl['photo_ids'][$pid] = true;
                if ($bboxArr !== null) {
                    $cl['photo_bboxes'][(string)$pid][] = $bboxArr;
                }
                if ($bboxArea > (float)($cl['sample_area'] ?? 0.0)) {
                    $cl['sample_photo_id'] = $pid;
                    $cl['sample_bbox'] = $bboxArr;
                    $cl['sample_area'] = $bboxArea;
                }
                unset($cl);
            } else {
                $clusters[] = [
                    'centroid' => array_map(static fn($x): float => (float)$x, $vec),
                    'count' => 1,
                    'photo_ids' => [$pid => true],
                    'photo_bboxes' => $bboxArr !== null ? [(string)$pid => [$bboxArr]] : [],
                    'sample_photo_id' => $pid,
                    'sample_bbox' => $bboxArr,
                    'sample_area' => $bboxArea,
                ];
            }
        }

        usort($clusters, static function (array $a, array $b): int {
            $pa = count($a['photo_ids']);
            $pb = count($b['photo_ids']);
            if ($pb !== $pa) {
                return $pb <=> $pa;
            }
            return $b['count'] <=> $a['count'];
        });

        $result = [];
        $unmatchedSeq = 1;
        foreach ($clusters as $idx => $cl) {
            $matchedName = null;
            $matchedAff = null;
            $bestIdSim = $this->matchThresholdForDim(count($cl['centroid']), 'checkin');
            foreach ($knownIdentities as $id) {
                $sim = $this->cosineSimilarity($cl['centroid'], $id['vector']);
                if ($sim >= $bestIdSim) {
                    $bestIdSim = $sim;
                    $matchedName = $id['name'];
                    $matchedAff = $id['affiliate'];
                }
            }

            $photoIds = array_values(array_map('intval', array_keys($cl['photo_ids'])));
            $label = $matchedName !== null ? $matchedName : ('人物分组 #' . $unmatchedSeq++);
            $result[] = [
                'cluster_id' => 'cluster_' . ($idx + 1),
                'label' => $label,
                'matched_name' => $matchedName,
                'matched_affiliate' => $matchedAff,
                'photo_count' => count($photoIds),
                'face_count' => $cl['count'],
                'photo_ids' => $photoIds,
                'sample_photo_id' => $cl['sample_photo_id'],
                'sample_photo_url' => '/api/event-photos/' . $cl['sample_photo_id'] . '/file',
                'sample_bbox' => $cl['sample_bbox'],
                'photo_bboxes' => $cl['photo_bboxes'],
            ];
        }
        return $result;
    }
}
