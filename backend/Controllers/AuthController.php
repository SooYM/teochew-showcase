<?php
declare(strict_types=1);

namespace TeochewShowcase\Controllers;

use TeochewShowcase\Auth\SessionAuth;
use TeochewShowcase\Http\CsrfGuard;
use TeochewShowcase\Http\Request;
use TeochewShowcase\Http\Response;
use TeochewShowcase\Repositories\AdminUserRepository;

final class AuthController
{
    public function __construct(
        private readonly SessionAuth $auth,
        private readonly AdminUserRepository $admins
    ) {
    }

    public function session(): never
    {
        Response::json([
            'ok' => true,
            'csrf_token' => CsrfGuard::token(),
            'admin' => $this->auth->user(),
        ]);
    }

    public function login(Request $request): never
    {
        if (!CsrfGuard::verify($request)) {
            Response::error('Invalid CSRF token.', 403, 'csrf_invalid');
        }
        $body = $request->json();
        $email = trim((string)($body['email'] ?? ''));
        $password = (string)($body['password'] ?? '');
        if ($email === '' || $password === '') {
            Response::error('Email and password are required.', 422, 'validation_error');
        }
        $row = $this->admins->findActiveByEmail($email);
        if ($row === null || !password_verify($password, (string)$row['password_hash'])) {
            Response::error('Invalid administrator credentials.', 401, 'invalid_credentials');
        }
        $admin = [
            'id' => (int)$row['id'],
            'email' => (string)$row['email'],
            'display_name' => (string)$row['display_name'],
            'role' => (string)$row['role'],
        ];
        $this->auth->login($admin);
        $this->admins->touchLastLogin($admin['id']);

        Response::json([
            'ok' => true,
            'admin' => $admin,
            'csrf_token' => CsrfGuard::token(),
        ]);
    }

    public function logout(Request $request): never
    {
        if (!CsrfGuard::verify($request)) {
            Response::error('Invalid CSRF token.', 403, 'csrf_invalid');
        }
        $this->auth->logout();
        Response::json([
            'ok' => true,
            'csrf_token' => CsrfGuard::token(),
        ]);
    }
}
