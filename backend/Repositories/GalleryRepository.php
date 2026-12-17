<?php
declare(strict_types=1);

namespace TeochewShowcase\Repositories;

use TeochewShowcase\Services\FaceRecognitionService;

final class GalleryRepository extends BaseRepository
{
    /**
     * @param array<string, mixed> $photoData
     * @param list<array{box:array{x:float,y:float,width:float,height:float},descriptor:list<float>,score:float}> $faces
     */
    public function createPhotoWithFaces(array $photoData, array $faces, FaceRecognitionService $faceService): int
    {
        $this->pdo->beginTransaction();
        try {
            $ins = $this->pdo->prepare(
                'INSERT INTO gallery_photos (title, caption, uploader_name, event_id, booth_id, stored_name, original_name, mime_type, file_size, image_width, image_height, face_count, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)'
            );
            $ins->execute([
                $photoData['title'],
                $photoData['caption'] ?? null,
                $photoData['uploader_name'] ?: 'Guest',
                !empty($photoData['event_id']) ? (int)$photoData['event_id'] : null,
                !empty($photoData['booth_id']) ? (int)$photoData['booth_id'] : null,
                $photoData['stored_name'],
                $photoData['original_name'],
                $photoData['mime_type'],
                (int)$photoData['file_size'],
                (int)$photoData['image_width'],
                (int)$photoData['image_height'],
                count($faces),
            ]);
            $photoId = (int)$this->pdo->lastInsertId();

            if ($faces !== []) {
                $existingClusters = $this->loadClustersWithCentroids();
                $all128 = [];
                foreach ($existingClusters as $c) {
                    if ($c['vector_dim'] === 128) {
                        $all128[] = $c['centroid'];
                    }
                }
                $mean128 = $faceService->computeMeanVector($all128);

                $insFace = $this->pdo->prepare(
                    'INSERT INTO gallery_photo_faces (photo_id, cluster_id, box_x, box_y, box_w, box_h, confidence, vector_dim, descriptor_json)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
                );
                $insCluster = $this->pdo->prepare(
                    'INSERT INTO face_clusters (cluster_code, label, centroid_json, vector_dim, face_count) VALUES (?, NULL, ?, ?, 1)'
                );
                $updCluster = $this->pdo->prepare(
                    'UPDATE face_clusters SET centroid_json = ?, face_count = face_count + 1 WHERE id = ?'
                );

                foreach ($faces as $face) {
                    $vec = $faceService->normalizeDescriptor($face['descriptor']);
                    $dim = count($vec);
                    $clusterId = $faceService->findMatchingClusterId($vec, $existingClusters, $dim === 128 ? $mean128 : null);

                    if ($clusterId === null) {
                        $code = 'P-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 5));
                        $insCluster->execute([$code, json_encode($vec), $dim]);
                        $clusterId = (int)$this->pdo->lastInsertId();
                        $existingClusters[] = [
                            'id' => $clusterId,
                            'centroid' => $vec,
                            'vector_dim' => $dim,
                            'face_count' => 1,
                        ];
                    } else {
                        foreach ($existingClusters as &$c) {
                            if ($c['id'] === $clusterId) {
                                $c['centroid'] = $faceService->updateCentroid($c['centroid'], $vec, $c['face_count']);
                                $c['face_count']++;
                                $updCluster->execute([json_encode($c['centroid']), $clusterId]);
                                break;
                            }
                        }
                        unset($c);
                    }

                    $box = $face['box'];
                    $insFace->execute([
                        $photoId,
                        $clusterId,
                        round((float)$box['x'], 4),
                        round((float)$box['y'], 4),
                        round((float)$box['width'], 4),
                        round((float)$box['height'], 4),
                        round((float)($face['score'] ?? 0.9), 4),
                        $dim,
                        json_encode($vec),
                    ]);
                }
            }

            $this->pdo->commit();
            return $photoId;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /** @return list<array{id:int,centroid:list<float>,vector_dim:int,face_count:int}> */
    private function loadClustersWithCentroids(): array
    {
        $rows = $this->pdo->query('SELECT id, centroid_json, vector_dim, face_count FROM face_clusters')->fetchAll();
        $out = [];
        foreach ($rows as $r) {
            $vec = json_decode((string)$r['centroid_json'], true);
            if (!is_array($vec) || $vec === []) {
                continue;
            }
            $out[] = [
                'id' => (int)$r['id'],
                'centroid' => array_map(static fn($v): float => (float)$v, $vec),
                'vector_dim' => (int)$r['vector_dim'],
                'face_count' => (int)$r['face_count'],
            ];
        }
        return $out;
    }

    /** @return list<array<string, mixed>> */
    public function listClusters(): array
    {
        $sql = 'SELECT c.id, c.cluster_code, c.label, c.face_count, c.updated_at,
                       (SELECT f.photo_id FROM gallery_photo_faces f INNER JOIN gallery_photos p ON p.id = f.photo_id
                        WHERE f.cluster_id = c.id AND p.is_active = 1 ORDER BY f.id DESC LIMIT 1) AS sample_photo_id,
                       (SELECT f.box_x FROM gallery_photo_faces f INNER JOIN gallery_photos p ON p.id = f.photo_id
                        WHERE f.cluster_id = c.id AND p.is_active = 1 ORDER BY f.id DESC LIMIT 1) AS sample_box_x,
                       (SELECT f.box_y FROM gallery_photo_faces f INNER JOIN gallery_photos p ON p.id = f.photo_id
                        WHERE f.cluster_id = c.id AND p.is_active = 1 ORDER BY f.id DESC LIMIT 1) AS sample_box_y,
                       (SELECT f.box_w FROM gallery_photo_faces f INNER JOIN gallery_photos p ON p.id = f.photo_id
                        WHERE f.cluster_id = c.id AND p.is_active = 1 ORDER BY f.id DESC LIMIT 1) AS sample_box_w,
                       (SELECT f.box_h FROM gallery_photo_faces f INNER JOIN gallery_photos p ON p.id = f.photo_id
                        WHERE f.cluster_id = c.id AND p.is_active = 1 ORDER BY f.id DESC LIMIT 1) AS sample_box_h
                FROM face_clusters c
                WHERE c.face_count > 0
                ORDER BY c.face_count DESC, c.updated_at DESC';
        return $this->pdo->query($sql)->fetchAll();
    }

    /**
     * @param list<float>|null $searchVec
     * @return list<array<string, mixed>>
     */
    public function listPhotos(string $sort = 'latest', int $clusterId = 0, ?array $searchVec = null, ?FaceRecognitionService $faceService = null): array
    {
        $where = ['p.is_active = 1'];
        $params = [];
        if ($clusterId > 0) {
            $where[] = 'EXISTS (SELECT 1 FROM gallery_photo_faces f WHERE f.photo_id = p.id AND f.cluster_id = ?)';
            $params[] = $clusterId;
        }
        $order = match ($sort) {
            'faces_desc' => 'p.face_count DESC, p.id DESC',
            'oldest' => 'p.id ASC',
            default => 'p.id DESC',
        };
        $sql = 'SELECT p.*, e.title_zh AS event_title_zh, e.title_en AS event_title_en,
                       b.booth_code, b.name_zh AS booth_name_zh, b.name_en AS booth_name_en
                FROM gallery_photos p
                LEFT JOIN events e ON e.id = p.event_id
                LEFT JOIN booths b ON b.id = p.booth_id
                WHERE ' . implode(' AND ', $where) . ' ORDER BY ' . $order;
        $stmt = $this->pdo->prepare($sql);
        $stmt->execute($params);
        $photos = $stmt->fetchAll();

        if ($photos === []) {
            return [];
        }

        $photoIds = array_map(static fn(array $r): int => (int)$r['id'], $photos);
        $placeholders = implode(',', array_fill(0, count($photoIds), '?'));
        $fStmt = $this->pdo->prepare(
            "SELECT f.id, f.photo_id, f.cluster_id, f.box_x, f.box_y, f.box_w, f.box_h, f.confidence, f.vector_dim, f.descriptor_json,
                    c.cluster_code, c.label AS cluster_label
             FROM gallery_photo_faces f
             LEFT JOIN face_clusters c ON c.id = f.cluster_id
             WHERE f.photo_id IN ($placeholders)
             ORDER BY f.id ASC"
        );
        $fStmt->execute($photoIds);
        $allFaces = $fStmt->fetchAll();

        $facesByPhoto = [];
        $pool128 = [];
        foreach ($allFaces as $f) {
            $pid = (int)$f['photo_id'];
            $facesByPhoto[$pid][] = $f;
            if ($searchVec !== null && (int)$f['vector_dim'] === 128) {
                $v = json_decode((string)$f['descriptor_json'], true);
                if (is_array($v) && count($v) === 128) {
                    $pool128[] = array_map(static fn($x): float => (float)$x, $v);
                }
            }
        }

        $mean128 = ($searchVec !== null && $faceService !== null && count($searchVec) === 128)
            ? $faceService->computeMeanVector($pool128)
            : null;

        foreach ($photos as &$photo) {
            $pid = (int)$photo['id'];
            $pFaces = $facesByPhoto[$pid] ?? [];
            $cleanFaces = [];
            $bestSim = 0.0;
            $bestMatched = false;
            $matchedFaceId = null;

            foreach ($pFaces as $f) {
                $sim = null;
                $matched = false;
                if ($searchVec !== null && $faceService !== null && (int)$f['vector_dim'] === count($searchVec)) {
                    $vec = json_decode((string)$f['descriptor_json'], true);
                    if (is_array($vec) && count($vec) === count($searchVec)) {
                        $vecF = array_map(static fn($x): float => (float)$x, $vec);
                        $rawSim = $faceService->cosineSimilarity($searchVec, $vecF);
                        $cenSim = ($mean128 !== null) ? $faceService->centeredCosineSimilarity($searchVec, $vecF, $mean128) : null;
                        $sim = $rawSim;
                        $matched = $faceService->isSearchMatch($rawSim, $cenSim, count($searchVec));
                        if ($rawSim > $bestSim) {
                            $bestSim = $rawSim;
                            if ($matched) {
                                $bestMatched = true;
                                $matchedFaceId = (int)$f['id'];
                            }
                        }
                    }
                }
                $cleanFaces[] = [
                    'id' => (int)$f['id'],
                    'cluster_id' => $f['cluster_id'] !== null ? (int)$f['cluster_id'] : null,
                    'cluster_code' => $f['cluster_code'],
                    'cluster_label' => $f['cluster_label'],
                    'box_x' => (float)$f['box_x'],
                    'box_y' => (float)$f['box_y'],
                    'box_w' => (float)$f['box_w'],
                    'box_h' => (float)$f['box_h'],
                    'confidence' => (float)$f['confidence'],
                    'similarity' => $sim,
                    'matched' => $matched,
                ];
            }

            $photo['id'] = $pid;
            $photo['face_count'] = (int)$photo['face_count'];
            $photo['image_url'] = '/api/gallery/photos/' . $pid . '/file';
            $photo['faces'] = $cleanFaces;
            $photo['match_similarity'] = $searchVec !== null ? round($bestSim, 4) : null;
            $photo['is_face_match'] = $searchVec !== null ? $bestMatched : false;
            $photo['matched_face_id'] = $matchedFaceId;
        }
        unset($photo);

        if ($searchVec !== null) {
            usort($photos, static function (array $a, array $b): int {
                $m = ($b['is_face_match'] ? 1 : 0) <=> ($a['is_face_match'] ? 1 : 0);
                if ($m !== 0) {
                    return $m;
                }
                $s = ((float)($b['match_similarity'] ?? 0.0)) <=> ((float)($a['match_similarity'] ?? 0.0));
                if ($s !== 0) {
                    return $s;
                }
                return ((int)$b['id']) <=> ((int)$a['id']);
            });
        }

        return $photos;
    }

    /** @return array<string, mixed>|null */
    public function findPhotoById(int $id): ?array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM gallery_photos WHERE id = ? LIMIT 1');
        $stmt->execute([$id]);
        $row = $stmt->fetch();
        return is_array($row) ? $row : null;
    }

    public function renameCluster(int $clusterId, string $label): void
    {
        $stmt = $this->pdo->prepare('UPDATE face_clusters SET label = ? WHERE id = ?');
        $stmt->execute([trim($label) !== '' ? trim($label) : null, $clusterId]);
    }

    public function deletePhoto(int $photoId): ?string
    {
        $this->pdo->beginTransaction();
        try {
            $photo = $this->findPhotoById($photoId);
            if ($photo === null) {
                $this->pdo->rollBack();
                return null;
            }
            $affectedClusters = $this->pdo->prepare('SELECT DISTINCT cluster_id FROM gallery_photo_faces WHERE photo_id = ? AND cluster_id IS NOT NULL');
            $affectedClusters->execute([$photoId]);
            $cIds = $affectedClusters->fetchAll(\PDO::FETCH_COLUMN);

            $del = $this->pdo->prepare('DELETE FROM gallery_photos WHERE id = ?');
            $del->execute([$photoId]);

            foreach ($cIds as $cid) {
                $cidInt = (int)$cid;
                $cntStmt = $this->pdo->prepare('SELECT COUNT(*) FROM gallery_photo_faces WHERE cluster_id = ?');
                $cntStmt->execute([$cidInt]);
                $remaining = (int)$cntStmt->fetchColumn();
                if ($remaining <= 0) {
                    $this->pdo->prepare('DELETE FROM face_clusters WHERE id = ?')->execute([$cidInt]);
                } else {
                    $this->pdo->prepare('UPDATE face_clusters SET face_count = ? WHERE id = ?')->execute([$remaining, $cidInt]);
                }
            }
            $this->pdo->commit();
            return (string)$photo['stored_name'];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }
}
