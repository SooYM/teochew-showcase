<?php
declare(strict_types=1);

namespace Teochew\Domain;

final class RegistrationCatalog
{
    public const OBSERVER_POSITION = '大会列席代表';
    public const OBSERVER_FEE_RM = 150.00;

    public const ACCOMMODATION_BOOKED = '选择酒店住宿配套';
    public const ACCOMMODATION_BOOKED_LEGACY = '已线上预订酒店';
    public const ACCOMMODATION_SHARED = '与其他同行者共房';
    public const ACCOMMODATION_SELF = '住宿自理';

    /** @var array<string, mixed>|null */
    private static ?array $dbHydrated = null;

    /** @param array<string, mixed>|null $bundle */
    public static function hydrate(?array $bundle): void
    {
        self::$dbHydrated = $bundle;
    }

    public static function observerFeeRm(): float
    {
        if (isset(self::$dbHydrated['positions']) && is_array(self::$dbHydrated['positions'])) {
            foreach (self::$dbHydrated['positions'] as $p) {
                if (!empty($p['is_observer']) || ($p['name_zh'] ?? '') === self::OBSERVER_POSITION) {
                    return (float)($p['fee_rm'] ?? self::OBSERVER_FEE_RM);
                }
            }
        }
        return self::OBSERVER_FEE_RM;
    }

    /** @return list<string> */
    public static function conventionPositions(): array
    {
        if (isset(self::$dbHydrated['positions']) && is_array(self::$dbHydrated['positions']) && self::$dbHydrated['positions'] !== []) {
            return array_values(array_map(static fn(array $p): string => (string)$p['name_zh'], self::$dbHydrated['positions']));
        }
        return [
            '马潮联会常委',
            '马潮联青中委',
            '马潮联妇中委',
            '马潮联会大会首席代表',
            '马潮联会大会副首席代表',
            '马潮联青大会首席代表',
            '马潮联青大会副首席代表',
            '马潮联妇大会首席代表',
            '马潮联妇大会副首席代表',
            '大会列席代表',
        ];
    }

    /** @return list<string> */
    public static function accommodationTypes(): array
    {
        if (isset(self::$dbHydrated['accommodation_types']) && is_array(self::$dbHydrated['accommodation_types']) && self::$dbHydrated['accommodation_types'] !== []) {
            return array_values(array_map(static function (array $a): string {
                $name = (string)$a['name_zh'];
                return $name === self::ACCOMMODATION_BOOKED_LEGACY ? self::ACCOMMODATION_BOOKED : $name;
            }, self::$dbHydrated['accommodation_types']));
        }
        return [
            self::ACCOMMODATION_BOOKED,
            self::ACCOMMODATION_SHARED,
            self::ACCOMMODATION_SELF,
        ];
    }

    /** @return array<string, array{id?: int, code: string, hotel_name?: string, room_type?: string, label: string, rate_rm: float}> */
    public static function hotelPackages(): array
    {
        if (isset(self::$dbHydrated['hotel_packages']) && is_array(self::$dbHydrated['hotel_packages']) && self::$dbHydrated['hotel_packages'] !== []) {
            $map = [];
            foreach (self::$dbHydrated['hotel_packages'] as $pkg) {
                $code = (string)$pkg['code'];
                $map[$code] = [
                    'id' => (int)($pkg['id'] ?? 0),
                    'code' => $code,
                    'hotel_name' => (string)($pkg['hotel_name'] ?? ''),
                    'room_type' => (string)($pkg['room_type'] ?? ''),
                    'label' => (string)$pkg['label'],
                    'rate_rm' => (float)$pkg['rate_rm'],
                ];
            }
            return $map;
        }
        return [
            'A1' => [
                'code' => 'A1',
                'hotel_name' => 'Sunway Resort Hotel',
                'room_type' => 'King Deluxe Room',
                'label' => 'A1-Sunway Resort Hotel: King Deluxe Room (RM597)',
                'rate_rm' => 597.00,
            ],
            'A2' => [
                'code' => 'A2',
                'hotel_name' => 'Sunway Resort Hotel',
                'room_type' => 'Twin Deluxe Room',
                'label' => 'A2-Sunway Resort Hotel: Twin Deluxe Room (RM597)',
                'rate_rm' => 597.00,
            ],
            'B1' => [
                'code' => 'B1',
                'hotel_name' => 'Sunway Pyramid Hotel',
                'room_type' => 'Deluxe King Room',
                'label' => 'B1-Sunway Pyramid Hotel: Deluxe King Room (RM397)',
                'rate_rm' => 397.00,
            ],
            'B2' => [
                'code' => 'B2',
                'hotel_name' => 'Sunway Pyramid Hotel',
                'room_type' => 'Deluxe Twin Room',
                'label' => 'B2-Sunway Pyramid Hotel: Deluxe Twin Room (RM397)',
                'rate_rm' => 397.00,
            ],
        ];
    }

    /** @return array<string, string> */
    public static function checkinDates(): array
    {
        return [
            '2027-08-15' => '15 August 2027',
            '2027-08-16' => '16 August 2027',
            '2027-08-17' => '17 August 2027',
        ];
    }

    /** @return array<string, string> */
    public static function checkoutDates(): array
    {
        return [
            '2027-08-17' => '17 August 2027',
            '2027-08-18' => '18 August 2027',
        ];
    }

    /** @return list<array{id: string, seq: int, label: string, exclusive_group?: string, image_url?: ?string}> */
    public static function activities(): array
    {
        if (isset(self::$dbHydrated['activities']) && is_array(self::$dbHydrated['activities']) && self::$dbHydrated['activities'] !== []) {
            return self::$dbHydrated['activities'];
        }
        return [
            ['id' => 'act_01', 'seq' => 1, 'label' => '8月15日（日）10.00 A.M. - 马潮联青全国七大区域运动比赛'],
            ['id' => 'act_02', 'seq' => 2, 'label' => '8月15日（日）10.00 A.M. - 马潮联会全国代表大会运动会 - 乒乓比赛'],
            ['id' => 'act_03', 'seq' => 3, 'label' => '8月15日（日）4.00 P.M. - 马潮联青干部会议'],
            ['id' => 'act_04', 'seq' => 4, 'label' => '8月16日（一）9.30 A.M. - 马潮联妇《展风华秀潮韵》才艺交流会'],
            ['id' => 'act_05', 'seq' => 5, 'label' => '8月16日（一）9.30 A.M. - 马潮联青全国学艺比赛颁奖礼'],
            ['id' => 'act_06', 'seq' => 6, 'label' => '8月16日（一）10.30 A.M. - 马潮联青潮州文化常识比赛'],
            ['id' => 'act_07', 'seq' => 7, 'label' => '8月16日（一）11.30 A.M. - 马潮联会、马潮联青及马潮联妇全国代表大会联合开幕典礼'],
            ['id' => 'act_08', 'seq' => 8, 'label' => '8月16日（一）2.00 P.M. - 半日游（A）吉隆坡老街与文化遗产漫游（每人只限选择参加其中一个旅游团，免收费）', 'exclusive_group' => 'half_day_tour'],
            ['id' => 'act_09', 'seq' => 9, 'label' => '8月16日（一）2.00 P.M. - 半日游（B）巴生仙境古城与老街历史之旅（每人只限选择参加其中一个旅游团，免收费）', 'exclusive_group' => 'half_day_tour'],
            ['id' => 'act_10', 'seq' => 10, 'label' => '8月16日（一）2.30 P.M. - 马潮联青全国代表大会'],
            ['id' => 'act_11', 'seq' => 11, 'label' => '8月16日（一）2.30 P.M. - 马潮联妇全国代表大会'],
            ['id' => 'act_12', 'seq' => 12, 'label' => '8月16日（一）6.30 P.M. - 接风宴“潮人之夜”'],
            ['id' => 'act_13', 'seq' => 13, 'label' => '8月17日（二）6.00 A.M. - 潮州行'],
            ['id' => 'act_14', 'seq' => 14, 'label' => '8月17日（二）9.30 A.M. - 马潮联会全国代表大会'],
            ['id' => 'act_15', 'seq' => 15, 'label' => '8月17日（二）1.00 P.M. - 学生才艺与文化表演'],
            ['id' => 'act_16', 'seq' => 16, 'label' => '8月17日（二）2.00 P.M. - 红头船大讲堂'],
            ['id' => 'act_17', 'seq' => 17, 'label' => '8月17日（二）3.30 P.M. - 马潮联会全国代表大会闭幕/降旗礼'],
            ['id' => 'act_18', 'seq' => 18, 'label' => '8月17日（二）6.30 P.M. - 马潮联会及雪隆潮州会馆周年纪念晚宴'],
        ];
    }

    /** @return list<array{id: string, label: string, options: list<string>}> */
    public static function meals(): array
    {
        return [
            ['id' => 'diet_type', 'label' => '荤素', 'options' => ['荤食', '素食']],
            ['id' => 'aug16_lunch', 'label' => '8月16日 - 午餐', 'options' => ['大会安排', '自理']],
            ['id' => 'aug16_dinner', 'label' => '8月16日 - 晚宴：“潮人之夜”接风宴', 'options' => ['大会安排', '自理']],
            ['id' => 'aug17_lunch', 'label' => '8月17日 - 午餐', 'options' => ['大会安排', '自理']],
            ['id' => 'aug17_dinner', 'label' => '8月17日 - 晚宴：马潮联会及雪隆潮州会馆周年纪念', 'options' => ['大会安排', '自理']],
        ];
    }

    /** @return array<string, array{code: string, title: string, date: string, time: string, venue: string}> */
    public static function subEvents(): array
    {
        return [
            'banquet_a' => [
                'code' => 'banquet_a',
                'title' => '接风宴“潮人之夜”',
                'date' => '2027年8月16日（星期一）',
                'time' => '6.30 P.M.（入席） / 7.00 P.M.（准时开席）',
                'venue' => 'Grand Ballroom，Sunway Resort Hotel，Level 15',
            ],
            'banquet_b' => [
                'code' => 'banquet_b',
                'title' => '马潮联会、雪隆潮州会馆周年纪念联合晚宴',
                'date' => '2027年8月17日（星期二）',
                'time' => '6.30 P.M.（入席） / 7.00 P.M.（准时开席）',
                'venue' => 'Grand Ballroom，Sunway Resort Hotel，Level 15',
            ],
            'forum_ai' => [
                'code' => 'forum_ai',
                'title' => '红头船大讲堂：AI',
                'date' => '2027年8月17日（星期二）',
                'time' => '2.00 P.M.',
                'venue' => 'Lagoon 2，Sunway Resort Hotel，Level 15',
            ],
        ];
    }

    public static function resolveHotelCode(?string $raw): ?string
    {
        if ($raw === null || trim($raw) === '') {
            return null;
        }
        $clean = trim($raw);
        foreach (self::hotelPackages() as $code => $pkg) {
            if ($clean === $code || $clean === $pkg['label'] || str_starts_with($clean, $code . '-')) {
                return $code;
            }
        }
        return null;
    }
}
