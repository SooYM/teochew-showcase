<?php
declare(strict_types=1);

namespace TeochewShowcase\Controllers;

use TeochewShowcase\Auth\SessionAuth;
use TeochewShowcase\Http\CsrfGuard;
use TeochewShowcase\Http\Request;
use TeochewShowcase\Http\Response;
use TeochewShowcase\Repositories\BoothRepository;

final class BoothController
{
    public function __construct(
        private readonly BoothRepository $booths,
        private readonly SessionAuth $auth
    ) {
    }

    public function index(Request $request): never
    {
        $category = $request->queryString('category');
        $zone = $request->queryString('zone');
        $q = $request->queryString('q');
        Response::json([
            'ok' => true,
            'categories' => $this->booths->listCategories(),
            'zones' => $this->booths->listZones(),
            'booths' => $this->booths->listBooths($category, $zone, $q),
        ]);
    }

    public function create(Request $request): never
    {
        $this->requireAdminCsrf($request);
        $data = $this->validateBoothPayload($request->json());
        $id = $this->booths->create($data);
        Response::json(['ok' => true, 'id' => $id, 'booth' => $this->booths->findById($id)], 201);
    }

    public function update(Request $request, int $id): never
    {
        $this->requireAdminCsrf($request);
        if ($this->booths->findById($id) === null) {
            Response::error('Booth not found.', 404, 'not_found');
        }
        $data = $this->validateBoothPayload($request->json());
        $this->booths->update($id, $data);
        Response::json(['ok' => true, 'booth' => $this->booths->findById($id)]);
    }

    public function delete(Request $request, int $id): never
    {
        $this->requireAdminCsrf($request);
        $this->booths->delete($id);
        Response::json(['ok' => true]);
    }

    private function requireAdminCsrf(Request $request): void
    {
        if (!$this->auth->isAdmin()) {
            Response::error('Administrator login required.', 403, 'forbidden');
        }
        if (!CsrfGuard::verify($request)) {
            Response::error('Invalid CSRF token.', 403, 'csrf_invalid');
        }
    }

    /**
     * @param array<string, mixed> $body
     * @return array<string, mixed>
     */
    private function validateBoothPayload(array $body): array
    {
        $code = strtoupper(trim((string)($body['booth_code'] ?? '')));
        $nameZh = trim((string)($body['name_zh'] ?? ''));
        $nameEn = trim((string)($body['name_en'] ?? ''));
        $catId = (int)($body['category_id'] ?? 0);
        $zoneId = (int)($body['zone_id'] ?? 0);
        if ($code === '' || $nameZh === '' || $nameEn === '' || $catId <= 0 || $zoneId <= 0) {
            Response::error('Booth code, bilingual names, category, and zone are required.', 422, 'validation_error');
        }
        return [
            'booth_code' => $code,
            'category_id' => $catId,
            'zone_id' => $zoneId,
            'name_zh' => $nameZh,
            'name_en' => $nameEn,
            'description_zh' => trim((string)($body['description_zh'] ?? '')),
            'description_en' => trim((string)($body['description_en'] ?? '')),
            'highlights_zh' => trim((string)($body['highlights_zh'] ?? '')),
            'highlights_en' => trim((string)($body['highlights_en'] ?? '')),
            'exhibitor_org' => trim((string)($body['exhibitor_org'] ?? '')),
            'contact_info' => trim((string)($body['contact_info'] ?? '')),
            'video_url' => trim((string)($body['video_url'] ?? '')),
            'is_featured' => !empty($body['is_featured']),
            'sort_order' => (int)($body['sort_order'] ?? 99),
        ];
    }
}
