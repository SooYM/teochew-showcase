<?php
declare(strict_types=1);

namespace Teochew\Domain;

final class MalaysianIcHelper
{
    /** @var array<string, string> Official Malaysian JPN birthplace / state codes */
    private const STATE_CODES = [
        '01' => 'Johor', '21' => 'Johor', '22' => 'Johor', '23' => 'Johor', '24' => 'Johor',
        '02' => 'Kedah', '25' => 'Kedah', '26' => 'Kedah', '27' => 'Kedah',
        '03' => 'Kelantan', '28' => 'Kelantan', '29' => 'Kelantan',
        '04' => 'Melaka', '30' => 'Melaka',
        '05' => 'Negeri Sembilan', '31' => 'Negeri Sembilan', '59' => 'Negeri Sembilan',
        '06' => 'Pahang', '32' => 'Pahang', '33' => 'Pahang',
        '07' => 'Pulau Pinang', '34' => 'Pulau Pinang', '35' => 'Pulau Pinang',
        '08' => 'Perak', '36' => 'Perak', '37' => 'Perak', '38' => 'Perak', '39' => 'Perak',
        '09' => 'Perlis', '40' => 'Perlis',
        '10' => 'Selangor', '41' => 'Selangor', '42' => 'Selangor', '43' => 'Selangor', '44' => 'Selangor',
        '11' => 'Terengganu', '45' => 'Terengganu', '46' => 'Terengganu',
        '12' => 'Sabah', '47' => 'Sabah', '48' => 'Sabah', '49' => 'Sabah',
        '13' => 'Sarawak', '50' => 'Sarawak', '51' => 'Sarawak', '52' => 'Sarawak', '53' => 'Sarawak',
        '14' => 'W.P. Kuala Lumpur', '54' => 'W.P. Kuala Lumpur', '55' => 'W.P. Kuala Lumpur', '56' => 'W.P. Kuala Lumpur', '57' => 'W.P. Kuala Lumpur',
        '15' => 'W.P. Labuan', '58' => 'W.P. Labuan',
        '16' => 'W.P. Putrajaya',
        '60' => 'Brunei', '61' => 'Indonesia', '62' => 'Cambodia/Laos/Vietnam', '63' => 'Laos',
        '64' => 'Myanmar', '65' => 'Philippines', '66' => 'Singapore', '67' => 'Thailand', '68' => 'Vietnam',
        '71' => 'Foreign-born (Before 2001)', '72' => 'Foreign-born',
        '74' => 'China', '75' => 'India', '76' => 'Pakistan', '77' => 'Saudi Arabia', '78' => 'Sri Lanka', '79' => 'Bangladesh',
        '82' => 'Unknown State', '83' => 'Asia-Pacific', '84' => 'South America', '85' => 'Africa',
        '86' => 'Europe', '87' => 'Britain/Ireland', '88' => 'Middle East', '89' => 'Far East',
        '90' => 'Caribbean', '91' => 'North America', '92' => 'Soviet/Eastern Europe', '93' => 'Other',
        '98' => 'Stateless', '99' => 'Unspecified',
    ];

    /**
     * @return array{valid: bool, normalized: string, gender: 'Male'|'Female'|null, state: string|null, error: string|null}
     */
    public static function parse(string $raw): array
    {
        $trimmed = trim($raw);
        if (!preg_match('/^(\d{2})(\d{2})(\d{2})-(\d{2})-(\d{4})$/', $trimmed, $m)) {
            return [
                'valid' => false,
                'normalized' => $trimmed,
                'gender' => null,
                'state' => null,
                'error' => '马来西亚身份证格式须为 YYMMDD-XX-YYYY（例：800101-14-5566）',
            ];
        }

        $mm = (int)$m[2];
        $dd = (int)$m[3];
        $stateCode = $m[4];
        $serial = $m[5];

        if ($mm < 1 || $mm > 12 || $dd < 1 || $dd > 31) {
            return [
                'valid' => false,
                'normalized' => $trimmed,
                'gender' => null,
                'state' => null,
                'error' => '身份证前 6 位出生日期（YYMMDD）无效',
            ];
        }

        if (!isset(self::STATE_CODES[$stateCode])) {
            return [
                'valid' => false,
                'normalized' => $trimmed,
                'gender' => null,
                'state' => null,
                'error' => "身份证州属代码（{$stateCode}）无效",
            ];
        }

        $lastDigit = (int)substr($serial, -1);
        $gender = ($lastDigit % 2 === 0) ? 'Female' : 'Male';

        return [
            'valid' => true,
            'normalized' => $trimmed,
            'gender' => $gender,
            'state' => self::STATE_CODES[$stateCode],
            'error' => null,
        ];
    }
}
