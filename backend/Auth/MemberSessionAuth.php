<?php
declare(strict_types=1);

namespace Teochew\Auth;

use Teochew\Repositories\PortalRepository;

final class MemberSessionAuth
{
    private const SESSION_MEMBER_ID = '_teochew_member_id';

    public function __construct(private readonly PortalRepository $repo)
    {
    }

    public function startSession(): void
    {
        if (session_status() === PHP_SESSION_NONE && !headers_sent()) {
            session_start([
                'cookie_httponly' => true,
                'cookie_samesite' => 'Lax',
                'use_strict_mode' => true,
            ]);
        }
    }

    /** @return array<string, mixed>|null */
    public function attemptLogin(string $email, string $password): ?array
    {
        $this->startSession();
        $member = $this->repo->findMemberByEmail(strtolower(trim($email)));
        if ($member === null || (int)$member['is_active'] !== 1) {
            return null;
        }
        if (!password_verify($password, (string)$member['password_hash'])) {
            return null;
        }
        session_regenerate_id(true);
        $_SESSION[self::SESSION_MEMBER_ID] = (int)$member['id'];
        $this->repo->touchMemberLogin((int)$member['id']);
        return $this->sanitize($member);
    }

    /** @return array<string, mixed>|null */
    public function loginById(int $memberId): ?array
    {
        $this->startSession();
        $member = $this->repo->findMemberById($memberId);
        if ($member === null || (int)$member['is_active'] !== 1) {
            return null;
        }
        session_regenerate_id(true);
        $_SESSION[self::SESSION_MEMBER_ID] = (int)$member['id'];
        $this->repo->touchMemberLogin((int)$member['id']);
        return $this->sanitize($member);
    }

    /** @return array<string, mixed>|null */
    public function currentMember(): ?array
    {
        $this->startSession();
        $id = $_SESSION[self::SESSION_MEMBER_ID] ?? null;
        if (!is_int($id) && !is_numeric($id)) {
            return null;
        }
        $member = $this->repo->findMemberById((int)$id);
        if ($member === null || (int)$member['is_active'] !== 1) {
            return null;
        }
        return $this->sanitize($member);
    }

    public function logout(): void
    {
        $this->startSession();
        unset($_SESSION[self::SESSION_MEMBER_ID]);
        session_regenerate_id(true);
    }

    /** @param array<string, mixed> $m
     *  @return array<string, mixed> */
    private function sanitize(array $m): array
    {
        return [
            'id' => (int)$m['id'],
            'member_code' => (string)$m['member_code'],
            'email' => (string)$m['email'],
            'display_name' => (string)$m['display_name'],
            'name_en' => (string)($m['name_en'] ?? ''),
            'phone' => (string)($m['phone'] ?? ''),
            'affiliate_name' => (string)($m['affiliate_name'] ?? ''),
            'rep_status' => (string)($m['rep_status'] ?? 'none'),
            'rep_affiliate_name' => (string)($m['rep_affiliate_name'] ?? ''),
            'rep_notes' => (string)($m['rep_notes'] ?? ''),
            'rep_requested_at' => $m['rep_requested_at'] ?? null,
            'qr_token' => (string)$m['qr_token'],
            'role' => 'member',
            'onboarding_completed' => $m['onboarding_completed_at'] !== null && trim((string)($m['affiliate_name'] ?? '')) !== '',
            'last_login_at' => $m['last_login_at'],
        ];
    }
}
