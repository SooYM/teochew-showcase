<?php
declare(strict_types=1);

namespace Teochew\Services;

use RuntimeException;
use Teochew\Config\AppConfig;
use Teochew\Repositories\SettingsRepository;

final class OAuthService
{
    public function __construct(
        private readonly AppConfig $config,
        private readonly SettingsRepository $settingsRepo
    ) {
    }

    private function settingOrEnv(string $settingKey, string $envKey): string
    {
        $all = $this->settingsRepo->all();
        $dbVal = trim((string)($all[$settingKey] ?? ''));
        if ($dbVal !== '') {
            return $dbVal;
        }
        return trim($this->config->get($envKey));
    }

    public function isConfigured(string $provider): bool
    {
        if ($provider === 'google') {
            return $this->settingOrEnv('google_client_id', 'GOOGLE_CLIENT_ID') !== ''
                && $this->settingOrEnv('google_client_secret', 'GOOGLE_CLIENT_SECRET') !== '';
        }
        if ($provider === 'facebook') {
            return $this->settingOrEnv('facebook_app_id', 'FACEBOOK_APP_ID') !== ''
                && $this->settingOrEnv('facebook_app_secret', 'FACEBOOK_APP_SECRET') !== '';
        }
        return false;
    }

    public function callbackUrl(string $provider): string
    {
        $base = rtrim($this->config->get('APP_URL', 'http://127.0.0.1:3240'), '/');
        return "{$base}/api/member/oauth/{$provider}/callback";
    }

    public function authorizationUrl(string $provider, string $state): string
    {
        if (!$this->isConfigured($provider)) {
            throw new RuntimeException(strtoupper($provider) . ' OAuth credentials are not configured');
        }
        $redirectUri = $this->callbackUrl($provider);
        if ($provider === 'google') {
            return 'https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
                'client_id' => $this->settingOrEnv('google_client_id', 'GOOGLE_CLIENT_ID'),
                'redirect_uri' => $redirectUri,
                'response_type' => 'code',
                'scope' => 'openid email profile',
                'state' => $state,
                'prompt' => 'select_account',
            ]);
        }
        return 'https://www.facebook.com/v20.0/dialog/oauth?' . http_build_query([
            'client_id' => $this->settingOrEnv('facebook_app_id', 'FACEBOOK_APP_ID'),
            'redirect_uri' => $redirectUri,
            'response_type' => 'code',
            'scope' => 'email,public_profile',
            'state' => $state,
        ]);
    }

    /** @return array{provider: string, provider_id: string, email: string, name: string} */
    public function exchangeCodeForProfile(string $provider, string $code): array
    {
        $redirectUri = $this->callbackUrl($provider);
        if ($provider === 'google') {
            $tokenRes = $this->httpJson('POST', 'https://oauth2.googleapis.com/token', [
                'code' => $code,
                'client_id' => $this->settingOrEnv('google_client_id', 'GOOGLE_CLIENT_ID'),
                'client_secret' => $this->settingOrEnv('google_client_secret', 'GOOGLE_CLIENT_SECRET'),
                'redirect_uri' => $redirectUri,
                'grant_type' => 'authorization_code',
            ]);
            $accessToken = (string)($tokenRes['access_token'] ?? '');
            if ($accessToken === '') {
                $errDetail = (string)($tokenRes['error_description'] ?? ($tokenRes['error'] ?? 'missing access_token'));
                throw new RuntimeException('Google OAuth token exchange failed: ' . $errDetail);
            }
            $profile = $this->httpJson('GET', 'https://www.googleapis.com/oauth2/v3/userinfo', [], [
                'Authorization: Bearer ' . $accessToken,
            ]);
            $email = strtolower(trim((string)($profile['email'] ?? '')));
            $sub = trim((string)($profile['sub'] ?? ''));
            $name = trim((string)($profile['name'] ?? $email));
            if ($email === '' || $sub === '') {
                throw new RuntimeException('Google profile missing email or sub');
            }
            return ['provider' => 'google', 'provider_id' => $sub, 'email' => $email, 'name' => $name];
        }

        $tokenUrl = 'https://graph.facebook.com/v20.0/oauth/access_token?' . http_build_query([
            'client_id' => $this->settingOrEnv('facebook_app_id', 'FACEBOOK_APP_ID'),
            'client_secret' => $this->settingOrEnv('facebook_app_secret', 'FACEBOOK_APP_SECRET'),
            'redirect_uri' => $redirectUri,
            'code' => $code,
        ]);
        $tokenRes = $this->httpJson('GET', $tokenUrl);
        $accessToken = (string)($tokenRes['access_token'] ?? '');
        if ($accessToken === '') {
            throw new RuntimeException('Facebook OAuth token exchange failed');
        }
        $profileUrl = 'https://graph.facebook.com/me?' . http_build_query([
            'fields' => 'id,name,email',
            'access_token' => $accessToken,
        ]);
        $profile = $this->httpJson('GET', $profileUrl);
        $fbId = trim((string)($profile['id'] ?? ''));
        $email = strtolower(trim((string)($profile['email'] ?? '')));
        $name = trim((string)($profile['name'] ?? 'Facebook Member'));
        if ($fbId === '') {
            throw new RuntimeException('Facebook profile missing id');
        }
        if ($email === '') {
            $email = "fb_{$fbId}@oauth.teochew2027.local";
        }
        return ['provider' => 'facebook', 'provider_id' => $fbId, 'email' => $email, 'name' => $name];
    }

    /**
     * Uses PHP cURL with OS native trusted CA store (CURLSSLOPT_NATIVE_CA) for reliable TLS on Windows & Linux.
     *
     * @param array<string, string> $postFields
     * @param list<string> $headers
     * @return array<string, mixed>
     */
    private function httpJson(string $method, string $url, array $postFields = [], array $headers = []): array
    {
        if (!function_exists('curl_init')) {
            throw new RuntimeException('PHP cURL extension is required for OAuth');
        }
        $ch = curl_init($url);
        if ($ch === false) {
            throw new RuntimeException('Failed to initialize cURL');
        }
        $allHeaders = array_merge(['Accept: application/json'], $headers);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 15,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
        ];
        if (defined('CURLSSLOPT_NATIVE_CA')) {
            $opts[CURLOPT_SSL_OPTIONS] = CURLSSLOPT_NATIVE_CA;
        }
        if ($method === 'POST') {
            $opts[CURLOPT_POST] = true;
            $opts[CURLOPT_POSTFIELDS] = http_build_query($postFields);
            $allHeaders[] = 'Content-Type: application/x-www-form-urlencoded';
        }
        $opts[CURLOPT_HTTPHEADER] = $allHeaders;
        curl_setopt_array($ch, $opts);

        $raw = curl_exec($ch);
        $curlErr = curl_error($ch);
        curl_close($ch);

        if (!is_string($raw) || $raw === '') {
            throw new RuntimeException('OAuth provider request failed: ' . ($curlErr ?: 'empty response'));
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            throw new RuntimeException('Invalid OAuth JSON response');
        }
        return $decoded;
    }
}
