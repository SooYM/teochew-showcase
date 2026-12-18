<?php
declare(strict_types=1);

namespace Teochew\Domain;

use DateTimeImmutable;

final class RegistrationFeeCalculator
{
    public function calculateNights(?string $checkinDate, ?string $checkoutDate): int
    {
        if ($checkinDate === null || $checkoutDate === null || $checkinDate === '' || $checkoutDate === '') {
            return 0;
        }
        try {
            $in = new DateTimeImmutable($checkinDate);
            $out = new DateTimeImmutable($checkoutDate);
        } catch (\Throwable) {
            return 0;
        }
        $diff = (int)$in->diff($out)->format('%r%a');
        return max(0, $diff);
    }

    /**
     * Returns calendar night keys (YYYY-MM-DD) covered by [checkinDate, checkoutDate).
     *
     * @return list<string>
     */
    public function expandNightDates(?string $checkinDate, ?string $checkoutDate): array
    {
        $nights = $this->calculateNights($checkinDate, $checkoutDate);
        if ($nights <= 0 || $checkinDate === null) {
            return [];
        }
        try {
            $cursor = new DateTimeImmutable($checkinDate);
        } catch (\Throwable) {
            return [];
        }
        $dates = [];
        for ($i = 0; $i < $nights; $i++) {
            $dates[] = $cursor->modify("+{$i} days")->format('Y-m-d');
        }
        return $dates;
    }

    /**
     * Twin rooms (A2 / B2 or any room_type/label containing Twin/双床) accommodate 2 delegates per full room.
     *
     * @param array<string, mixed> $pkg
     */
    public static function isTwinPackage(string $code, array $pkg = []): bool
    {
        $upper = strtoupper(trim($code));
        if ($upper === 'A2' || $upper === 'B2') {
            return true;
        }
        $haystack = strtolower((string)($pkg['room_type'] ?? '') . ' ' . (string)($pkg['label'] ?? ''));
        return str_contains($haystack, 'twin') || str_contains($haystack, '双床');
    }

    /**
     * @param list<array<string, mixed>> $delegates
     * @param array<string, mixed> $overrides Optional user-adjusted room nights or counts from Section C
     * @return array{
     *   count_central_committee: int,
     *   count_youth_committee: int,
     *   count_women_committee: int,
     *   count_observers: int,
     *   count_total_delegates: int,
     *   registration_fee_rm: float,
     *   hotel_a1_nights: int,
     *   hotel_a2_nights: int,
     *   hotel_b1_nights: int,
     *   hotel_b2_nights: int,
     *   hotel_fee_rm: float,
     *   grand_total_rm: float
     * }
     */
    public function calculateSummary(array $delegates, array $overrides = []): array
    {
        $central = 0;
        $youth = 0;
        $women = 0;
        $observers = 0;

        $packages = RegistrationCatalog::hotelPackages();
        $nightsByPkg = ['A1' => 0, 'A2' => 0, 'B1' => 0, 'B2' => 0];
        /** @var array<string, array<string, int>> Per-calendar-night guest counts for Twin packages */
        $twinGuestsByDate = [];
        /** @var array<string, bool> Tracks already-billed roommate pairs on non-Twin rooms to prevent double charge */
        $billedKingPairs = [];
        foreach (array_keys($packages) as $code) {
            if (!isset($nightsByPkg[$code])) {
                $nightsByPkg[$code] = 0;
            }
        }

        // Index delegates by normalized Chinese/English name for explicit roommate pair detection
        $bookedNamesByPkg = [];
        foreach ($delegates as $d) {
            $accTmp = (string)($d['accommodation_type'] ?? '');
            if ($accTmp !== RegistrationCatalog::ACCOMMODATION_BOOKED) {
                continue;
            }
            $codeTmp = RegistrationCatalog::resolveHotelCode((string)($d['hotel_package'] ?? ''));
            if ($codeTmp === null) {
                continue;
            }
            $nZh = mb_strtolower(trim((string)($d['name_zh'] ?? '')));
            $nEn = mb_strtolower(trim((string)($d['name_en'] ?? '')));
            if ($nZh !== '') {
                $bookedNamesByPkg[$codeTmp][$nZh] = true;
            }
            if ($nEn !== '') {
                $bookedNamesByPkg[$codeTmp][$nEn] = true;
            }
        }

        foreach ($delegates as $delegate) {
            $pos = (string)($delegate['convention_position'] ?? '');
            if ($pos === '马潮联会常委') {
                $central++;
            } elseif ($pos === '马潮联青中委') {
                $youth++;
            } elseif ($pos === '马潮联妇中委') {
                $women++;
            } elseif ($pos === RegistrationCatalog::OBSERVER_POSITION) {
                $observers++;
            }

            $acc = (string)($delegate['accommodation_type'] ?? '');
            if ($acc === RegistrationCatalog::ACCOMMODATION_BOOKED) {
                $pkgCode = RegistrationCatalog::resolveHotelCode((string)($delegate['hotel_package'] ?? ''));
                $checkin = isset($delegate['checkin_date']) ? (string)$delegate['checkin_date'] : null;
                $checkout = isset($delegate['checkout_date']) ? (string)$delegate['checkout_date'] : null;
                if ($pkgCode !== null) {
                    $pkgMeta = $packages[$pkgCode] ?? [];
                    if (self::isTwinPackage($pkgCode, $pkgMeta)) {
                        foreach ($this->expandNightDates($checkin, $checkout) as $nightKey) {
                            $twinGuestsByDate[$pkgCode][$nightKey] = ($twinGuestsByDate[$pkgCode][$nightKey] ?? 0) + 1;
                        }
                    } else {
                        // Even on King rooms (A1/B1), if two booked delegates explicitly assign each other as roommate,
                        // bill the shared room only once (either one can pay, zero double charge).
                        $selfName = mb_strtolower(trim((string)($delegate['name_zh'] ?? $delegate['name_en'] ?? '')));
                        $rmName = mb_strtolower(trim((string)($delegate['roommate_name'] ?? '')));
                        $skipDuplicate = false;
                        if ($rmName !== '' && $selfName !== '' && $rmName !== $selfName && isset($bookedNamesByPkg[$pkgCode][$rmName])) {
                            $pair = [$selfName, $rmName];
                            sort($pair);
                            $pairKey = $pkgCode . '|' . $pair[0] . '|' . $pair[1];
                            if (isset($billedKingPairs[$pairKey])) {
                                $skipDuplicate = true;
                            } else {
                                $billedKingPairs[$pairKey] = true;
                            }
                        }
                        if (!$skipDuplicate) {
                            $nights = $this->calculateNights($checkin, $checkout);
                            if ($nights > 0) {
                                $nightsByPkg[$pkgCode] += $nights;
                            }
                        }
                    }
                }
            }
        }

        // Convert Twin guest-nights into actual full Twin room-nights (2 delegates per Twin room per night)
        foreach ($twinGuestsByDate as $pkgCode => $dateCounts) {
            $roomNights = 0;
            foreach ($dateCounts as $guestCount) {
                $roomNights += (int)ceil($guestCount / 2);
            }
            $nightsByPkg[$pkgCode] = ($nightsByPkg[$pkgCode] ?? 0) + $roomNights;
        }

        // Allow Section C explicit non-negative integer overrides if provided
        if (isset($overrides['hotel_a1_nights']) && is_numeric($overrides['hotel_a1_nights'])) {
            $nightsByPkg['A1'] = max(0, (int)$overrides['hotel_a1_nights']);
        }
        if (isset($overrides['hotel_a2_nights']) && is_numeric($overrides['hotel_a2_nights'])) {
            $nightsByPkg['A2'] = max(0, (int)$overrides['hotel_a2_nights']);
        }
        if (isset($overrides['hotel_b1_nights']) && is_numeric($overrides['hotel_b1_nights'])) {
            $nightsByPkg['B1'] = max(0, (int)$overrides['hotel_b1_nights']);
        }
        if (isset($overrides['hotel_b2_nights']) && is_numeric($overrides['hotel_b2_nights'])) {
            $nightsByPkg['B2'] = max(0, (int)$overrides['hotel_b2_nights']);
        }

        $registrationFee = round($observers * RegistrationCatalog::observerFeeRm(), 2);
        $hotelFeeSum = 0.0;
        foreach ($nightsByPkg as $code => $nights) {
            $rate = isset($packages[$code]['rate_rm']) ? (float)$packages[$code]['rate_rm'] : 0.0;
            $hotelFeeSum += $nights * $rate;
        }
        $hotelFee = round($hotelFeeSum, 2);

        return [
            'count_central_committee' => $central,
            'count_youth_committee' => $youth,
            'count_women_committee' => $women,
            'count_observers' => $observers,
            'count_total_delegates' => count($delegates),
            'registration_fee_rm' => $registrationFee,
            'hotel_a1_nights' => $nightsByPkg['A1'],
            'hotel_a2_nights' => $nightsByPkg['A2'],
            'hotel_b1_nights' => $nightsByPkg['B1'],
            'hotel_b2_nights' => $nightsByPkg['B2'],
            'hotel_fee_rm' => $hotelFee,
            'grand_total_rm' => round($registrationFee + $hotelFee, 2),
        ];
    }
}
