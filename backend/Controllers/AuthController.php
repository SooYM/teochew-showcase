<?php
declare(strict_types=1);

namespace Teochew\Controllers;

use Teochew\Auth\MemberSessionAuth;
use Teochew\Auth\SessionAuth;
use Teochew\Http\CsrfGuard;
use Teochew\Http\Request;
use Teochew\Http\Response;
use Teochew\Repositories\AdminUserRepository;

final class AuthController
{
    public function __construct(
        private readonly SessionAuth $auth,
        private readonly MemberSessionAuth $memberAuth,
        private readonly AdminUserRepository $adminRepo,
        private readonly CsrfGuard $csrfGuard
    ) {
    }

    public function me(): never
    {
        $user = $this->auth->currentUser();
        Response::json([
            'ok' => true,
            'authenticated' => $user !== null,
            'user' => $user,
            'csrf_token' => $this->csrfGuard->token(),
        ]);
    }

    public function login(Request $request): never
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效，请刷新页面重试', 403);
        }
        $email = trim((string)$request->input('email', ''));
        $password = (string)$request->input('password', '');
        if ($email === '' || $password === '') {
            Response::error('请输入电邮地址与密码', 422);
        }

        $user = $this->auth->attemptLogin($email, $password);
        if ($user === null) {
            Response::error('电邮地址或密码错误', 401);
        }

        Response::json([
            'ok' => true,
            'user' => $user,
            'csrf_token' => $this->csrfGuard->token(),
        ]);
    }

    public function logout(Request $request): never
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效', 403);
        }
        unset($_SESSION['guest_chat_ns']);
        $this->auth->logout();
        $this->memberAuth->logout();
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_regenerate_id(true);
        }
        Response::json(['ok' => true]);
    }

    public function unifiedLogin(Request $request): never
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效，请刷新页面重试', 403);
        }
        $email = strtolower(trim((string)$request->input('email', '')));
        $password = (string)$request->input('password', '');
        if ($email === '' || $password === '') {
            Response::error('请输入电邮地址与密码', 422);
        }

        // 1. Check staff/admin/attendance_officer accounts first
        $adminUser = $this->auth->attemptLogin($email, $password);
        if ($adminUser !== null) {
            $this->memberAuth->logout();
            $redirect = ($adminUser['role'] === 'attendance_officer') ? '/attendance' : '/admin';
            Response::json([
                'ok' => true,
                'account_type' => 'staff',
                'role' => $adminUser['role'],
                'user' => $adminUser,
                'redirect' => $redirect,
                'csrf_token' => $this->csrfGuard->token(),
            ]);
        }

        // 2. Check member accounts
        $memberUser = $this->memberAuth->attemptLogin($email, $password);
        if ($memberUser !== null) {
            $this->auth->logout();
            Response::json([
                'ok' => true,
                'account_type' => 'member',
                'role' => 'member',
                'member' => $memberUser,
                'redirect' => '/portal',
                'csrf_token' => $this->csrfGuard->token(),
            ]);
        }

        Response::error('电邮地址或密码错误', 401);
    }

    public function completeOnboarding(Request $request): never
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效', 403);
        }
        $user = $this->auth->currentUser();
        if ($user === null) {
            Response::error('请先登录管理员账号', 401);
        }
        $this->adminRepo->markOnboardingCompleted((int)$user['id']);
        Response::json(['ok' => true]);
    }

    public function changePassword(Request $request): never
    {
        if (!$this->csrfGuard->verify($request)) {
            Response::error('安全验证已失效', 403);
        }
        $user = $this->auth->currentUser();
        if ($user === null) {
            Response::error('请先登录管理员账号', 401);
        }
        $currentPassword = (string)$request->input('current_password', '');
        $newPassword = (string)$request->input('new_password', '');
        if (strlen($newPassword) < 10) {
            Response::error('新密码长度须至少 10 位字符', 422);
        }
        $record = $this->adminRepo->findById((int)$user['id']);
        if ($record === null || !password_verify($currentPassword, (string)$record['password_hash'])) {
            Response::error('当前密码不正确', 422);
        }
        $this->adminRepo->updatePassword((int)$user['id'], $newPassword);
        Response::json(['ok' => true, 'message' => '密码已更新']);
    }
}
