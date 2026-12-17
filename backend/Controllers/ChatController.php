<?php
declare(strict_types=1);

namespace TeochewShowcase\Controllers;

use TeochewShowcase\Http\Request;
use TeochewShowcase\Http\Response;
use TeochewShowcase\Services\RagChatService;

final class ChatController
{
    public function __construct(private readonly RagChatService $rag)
    {
    }

    public function ask(Request $request): never
    {
        $body = $request->json();
        $question = trim((string)($body['question'] ?? ''));
        $lang = ($body['lang'] ?? 'zh') === 'en' ? 'en' : 'zh';
        $sessionId = preg_replace('/[^A-Za-z0-9_-]/', '', (string)($body['session_id'] ?? 'default')) ?: 'default';
        if ($question === '') {
            Response::error('Question is required.', 422, 'validation_error');
        }
        $res = $this->rag->answer($question, $lang, $sessionId);
        Response::json([
            'ok' => true,
            'answer' => $res['answer'],
            'sources' => $res['sources'],
            'blocked' => $res['blocked'],
        ]);
    }

    public function history(Request $request): never
    {
        $sessionId = preg_replace('/[^A-Za-z0-9_-]/', '', $request->queryString('session_id', 'default')) ?: 'default';
        Response::json([
            'ok' => true,
            'messages' => $this->rag->history($sessionId),
        ]);
    }
}
