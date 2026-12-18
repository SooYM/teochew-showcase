<?php
declare(strict_types=1);

namespace Teochew\Domain;

/**
 * Multi-signal anti-duplication algorithm for convention delegates.
 * Prevents duplicate registrations both within a single batch and across all non-cancelled batches.
 */
final class DuplicateDelegateDetector
{
    public static function normalizeId(string $raw): string
    {
        return strtoupper((string)preg_replace('/[^a-zA-Z0-9]/', '', trim($raw)));
    }

    public static function normalizePhone(string $raw): string
    {
        $digits = (string)preg_replace('/\D+/', '', trim($raw));
        if (str_starts_with($digits, '60') && strlen($digits) >= 10) {
            return '0' . substr($digits, 2);
        }
        return $digits;
    }

    public static function normalizeName(string $raw): string
    {
        $collapsed = (string)preg_replace('/\s+/u', ' ', trim($raw));
        return mb_strtolower($collapsed);
    }

    /**
     * @param list<array<string, mixed>> $incomingDelegates
     * @param list<array<string, mixed>> $existingRecords Active (non-cancelled) DB delegates excluding current batch
     * @return array<string, string> Map of field key -> human-readable duplicate error message
     */
    public function detect(array $incomingDelegates, array $existingRecords): array
    {
        $errors = [];

        // Build O(1) lookup tables for existing active registrations
        $existingById = [];
        $existingByZhPhone = [];
        $existingByEnPhone = [];

        foreach ($existingRecords as $rec) {
            $normId = self::normalizeId((string)($rec['normalized_ic'] ?? $rec['ic_number'] ?? ''));
            if ($normId !== '' && !isset($existingById[$normId])) {
                $existingById[$normId] = $rec;
            }
            $normPhone = self::normalizePhone((string)($rec['phone'] ?? ''));
            if ($normPhone !== '') {
                $zh = self::normalizeName((string)($rec['name_zh'] ?? ''));
                if ($zh !== '' && !isset($existingByZhPhone["{$zh}|{$normPhone}"])) {
                    $existingByZhPhone["{$zh}|{$normPhone}"] = $rec;
                }
                $en = self::normalizeName((string)($rec['name_en'] ?? ''));
                if ($en !== '' && !isset($existingByEnPhone["{$en}|{$normPhone}"])) {
                    $existingByEnPhone["{$en}|{$normPhone}"] = $rec;
                }
            }
        }

        // Track within-batch identities
        $batchIds = [];
        $batchZhPhones = [];
        $batchEnPhones = [];

        foreach ($incomingDelegates as $idx => $d) {
            $num = $idx + 1;
            $nameZh = trim((string)($d['name_zh'] ?? ''));
            $nameEn = trim((string)($d['name_en'] ?? ''));
            $icRaw = trim((string)($d['ic_number'] ?? ''));
            $phoneRaw = trim((string)($d['phone'] ?? ''));

            $normId = self::normalizeId($icRaw);
            $normPhone = self::normalizePhone($phoneRaw);
            $normZh = self::normalizeName($nameZh);
            $normEn = self::normalizeName($nameEn);

            // 1. Within-batch exact normalized IC/Passport check
            if ($normId !== '') {
                if (isset($batchIds[$normId])) {
                    $firstNum = $batchIds[$normId];
                    $errors["delegates.{$idx}.ic_number"] = sprintf(
                        '代表（%d）%s 的证件号（%s）与本批次代表（%d）重复，不可重复报名',
                        $num,
                        $nameZh !== '' ? $nameZh : $nameEn,
                        $icRaw,
                        $firstNum
                    );
                    continue;
                }
                $batchIds[$normId] = $num;
            }

            // 2. Within-batch composite (Name + Phone) check
            if ($normPhone !== '') {
                $zhKey = $normZh !== '' ? "{$normZh}|{$normPhone}" : '';
                $enKey = $normEn !== '' ? "{$normEn}|{$normPhone}" : '';
                if ($zhKey !== '' && isset($batchZhPhones[$zhKey])) {
                    $errors["delegates.{$idx}.phone"] = sprintf(
                        '代表（%d）%s 与本批次代表（%d）姓名及手机号完全相同，疑似重复报名',
                        $num,
                        $nameZh,
                        $batchZhPhones[$zhKey]
                    );
                    continue;
                }
                if ($enKey !== '' && isset($batchEnPhones[$enKey])) {
                    $errors["delegates.{$idx}.phone"] = sprintf(
                        '代表（%d）%s 与本批次代表（%d）英文姓名及手机号完全相同，疑似重复报名',
                        $num,
                        $nameEn,
                        $batchEnPhones[$enKey]
                    );
                    continue;
                }
                if ($zhKey !== '') {
                    $batchZhPhones[$zhKey] = $num;
                }
                if ($enKey !== '') {
                    $batchEnPhones[$enKey] = $num;
                }
            }

            // 3. Cross-batch exact normalized IC/Passport check
            if ($normId !== '' && isset($existingById[$normId])) {
                $hit = $existingById[$normId];
                $errors["delegates.{$idx}.ic_number"] = sprintf(
                    '代表（%d）%s 的证件号（%s）已在批次 %s（%s）中报名，如需修改请编辑原批次',
                    $num,
                    $nameZh !== '' ? $nameZh : $nameEn,
                    $icRaw,
                    (string)($hit['reference_no'] ?? ''),
                    (string)($hit['affiliate_name'] ?? '')
                );
                continue;
            }

            // 4. Cross-batch composite (Name + Phone) check
            if ($normPhone !== '') {
                $zhHit = $normZh !== '' ? ($existingByZhPhone["{$normZh}|{$normPhone}"] ?? null) : null;
                $enHit = $normEn !== '' ? ($existingByEnPhone["{$normEn}|{$normPhone}"] ?? null) : null;
                $hit = $zhHit ?? $enHit;
                if ($hit !== null) {
                    $errors["delegates.{$idx}.phone"] = sprintf(
                        '代表（%d）%s（手机 %s）已在批次 %s（%s）中报名，系统已拦截重复提交',
                        $num,
                        $nameZh !== '' ? $nameZh : $nameEn,
                        $phoneRaw,
                        (string)($hit['reference_no'] ?? ''),
                        (string)($hit['affiliate_name'] ?? '')
                    );
                }
            }
        }

        return $errors;
    }
}
