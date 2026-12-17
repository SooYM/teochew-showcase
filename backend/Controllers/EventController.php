<?php
declare(strict_types=1);

namespace TeochewShowcase\Controllers;

use TeochewShowcase\Auth\SessionAuth;
use TeochewShowcase\Http\CsrfGuard;
use TeochewShowcase\Http\Request;
use TeochewShowcase\Http\Response;
use TeochewShowcase\Repositories\EventRepository;

final class EventController
{
    public function __construct(
        private readonly EventRepository $events,
        private readonly SessionAuth $auth
    ) {
    }

    public function index(Request $request): never
    {
        $day = $request->queryString('day');
        Response::json([
            'ok' => true,
            'meta' => $this->events->getMeta(),
            'days' => $this->events->listDays(),
            'venues' => $this->events->listVenues(),
            'events' => $this->events->listEvents($day),
        ]);
    }

    public function create(Request $request): never
    {
        $this->requireAdminCsrf($request);
        $data = $this->validatePayload($request->json());
        $id = $this->events->create($data);
        Response::json(['ok' => true, 'id' => $id], 201);
    }

    public function update(Request $request, int $id): never
    {
        $this->requireAdminCsrf($request);
        $data = $this->validatePayload($request->json());
        $this->events->update($id, $data);
        Response::json(['ok' => true]);
    }

    public function delete(Request $request, int $id): never
    {
        $this->requireAdminCsrf($request);
        $this->events->delete($id);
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
    private function validatePayload(array $body): array
    {
        $code = strtoupper(trim((string)($body['event_code'] ?? '')));
        $titleZh = trim((string)($body['title_zh'] ?? ''));
        $titleEn = trim((string)($body['title_en'] ?? ''));
        $dayId = (int)($body['day_id'] ?? 0);
        $venueId = (int)($body['venue_id'] ?? 0);
        $startTime = trim((string)($body['start_time'] ?? ''));
        if ($code === '' || $titleZh === '' || $titleEn === '' || $dayId <= 0 || $venueId <= 0 || $startTime === '') {
            Response::error('Event code, bilingual titles, day, venue, and start time are required.', 422, 'validation_error');
        }
        return [
            'event_code' => $code,
            'day_id' => $dayId,
            'venue_id' => $venueId,
            'title_zh' => $titleZh,
            'title_en' => $titleEn,
            'summary_zh' => trim((string)($body['summary_zh'] ?? '')),
            'summary_en' => trim((string)($body['summary_en'] ?? '')),
            'start_time' => $startTime,
            'end_time' => trim((string)($body['end_time'] ?? '')),
            'category_tag' => trim((string)($body['category_tag'] ?? 'plenary')),
            'is_featured' => !empty($body['is_featured']),
            'sort_order' => (int)($body['sort_order'] ?? 99),
        ];
    }
}
