<?php
declare(strict_types=1);

use Teochew\Domain\ConventionFormValidator;
use Teochew\Domain\EventRsvpValidator;
use Teochew\Domain\MalaysianIcHelper;
use Teochew\Domain\RegistrationCatalog;
use Teochew\Domain\RegistrationFeeCalculator;
use Teochew\Services\FaceRecognitionService;

$rootDir = dirname(__DIR__);
require_once $rootDir . '/backend/autoload.php';

$passed = 0;
$failed = 0;

function assertTrue(bool $cond, string $label): void
{
    global $passed, $failed;
    if ($cond) {
        $passed++;
        echo "[PASS] {$label}\n";
    } else {
        $failed++;
        echo "[FAIL] {$label}\n";
    }
}

$calc = new RegistrationFeeCalculator();

// Test 1: Night calculation
assertTrue($calc->calculateNights('2027-08-15', '2027-08-17') === 2, 'Nights 15->17 equals 2');
assertTrue($calc->calculateNights('2027-08-15', '2027-08-18') === 3, 'Nights 15->18 equals 3');
assertTrue($calc->calculateNights('2027-08-17', '2027-08-17') === 0, 'Nights 17->17 equals 0');

// Test 2: Fee summary calculation (Observer RM150 + Hotel A1 RM597*2 + Shared room RM0)
$summary = $calc->calculateSummary([
    [
        'convention_position' => '马潮联会常委',
        'accommodation_type' => RegistrationCatalog::ACCOMMODATION_BOOKED,
        'hotel_package' => 'A1-Sunway Resort Hotel: King Deluxe Room (RM597)',
        'checkin_date' => '2027-08-15',
        'checkout_date' => '2027-08-17',
    ],
    [
        'convention_position' => '大会列席代表',
        'accommodation_type' => RegistrationCatalog::ACCOMMODATION_SHARED,
        'hotel_package' => 'A1-Sunway Resort Hotel: King Deluxe Room (RM597)',
        'checkin_date' => '2027-08-15',
        'checkout_date' => '2027-08-17',
    ],
    [
        'convention_position' => '大会列席代表',
        'accommodation_type' => RegistrationCatalog::ACCOMMODATION_SELF,
        'hotel_package' => null,
        'checkin_date' => null,
        'checkout_date' => null,
    ],
]);
assertTrue($summary['count_central_committee'] === 1, 'Central committee count = 1');
assertTrue($summary['count_observers'] === 2, 'Observer count = 2');
assertTrue($summary['registration_fee_rm'] === 300.0, 'Observer fee = RM300');
assertTrue($summary['hotel_a1_nights'] === 2, 'A1 nights = 2 (shared room not double-counted)');
assertTrue($summary['hotel_fee_rm'] === 1194.0, 'Hotel fee = RM1194');
assertTrue($summary['grand_total_rm'] === 1494.0, 'Grand total = RM1494');

// Test 3: ConventionFormValidator mutual exclusion for Half-Day Tour A & B
$convVal = new ConventionFormValidator($calc);
$convVal->validate([
    'affiliate_name' => '雪隆潮州会馆',
    'contact_name_zh' => '陈大明',
    'contact_name_en' => 'Tan Ta Ming',
    'contact_phone' => '012-3456789',
    'contact_email' => 'contact@example.com',
    'delegates' => [[
        'name_zh' => '陈大明',
        'name_en' => 'TAN TA MING',
        'gender' => 'Male',
        'ic_number' => '800101-14-5566',
        'phone' => '012-3456789',
        'affiliate_position' => '会长',
        'convention_position' => '马潮联会常委',
        'accommodation_type' => RegistrationCatalog::ACCOMMODATION_SELF,
        'activities' => ['act_08' => '参与', 'act_09' => '参与'],
        'meals' => ['diet_type' => '荤食'],
    ]],
]);
assertTrue($convVal->hasErrors() && isset($convVal->errors()['delegates.0.activities']), 'Tour A + Tour B mutual exclusion rejected');

// Test 4: Self-managed accommodation skips hotel/date requirement
$validSelf = $convVal->validate([
    'affiliate_name' => '雪隆潮州会馆',
    'contact_name_zh' => '陈大明',
    'contact_name_en' => 'Tan Ta Ming',
    'contact_phone' => '012-3456789',
    'contact_email' => 'contact@example.com',
    'delegates' => [[
        'name_zh' => '陈大明',
        'name_en' => 'TAN TA MING',
        'gender' => 'Male',
        'ic_number' => '800101-14-5566',
        'phone' => '012-3456789',
        'affiliate_position' => '会长',
        'convention_position' => '马潮联会常委',
        'accommodation_type' => RegistrationCatalog::ACCOMMODATION_SELF,
        'activities' => ['act_08' => '参与', 'act_09' => '不参与'],
        'meals' => ['diet_type' => '素食'],
    ]],
]);
assertTrue(!$convVal->hasErrors(), 'Self-managed accommodation passes without hotel/dates');
assertTrue($validSelf['delegates'][0]['hotel_package'] === null, 'Self-managed clears hotel package');

// Test 5: EventRsvpValidator
$rsvpVal = new EventRsvpValidator();
$rsvpData = $rsvpVal->validate([
    'event_code' => 'banquet_a',
    'name_zh' => '林丽华',
    'name_en' => 'Lim Li Hua',
    'organization' => '槟榔屿潮州会馆',
    'title' => '妇女组主任',
    'phone' => '016-2223344',
    'attending' => true,
    'attendee_count' => 3,
]);
assertTrue(!$rsvpVal->hasErrors() && $rsvpData['attendee_count'] === 3, 'Valid Banquet A RSVP passes');

$rsvpVal->validate([
    'event_code' => 'forum_ai',
    'name_zh' => '林丽华',
    'name_en' => 'Lim Li Hua',
    'organization' => '槟榔屿潮州会馆',
    'title' => '妇女组主任',
    'phone' => '016-2223344',
    'attending' => true,
    'attendee_count' => 0,
]);
assertTrue($rsvpVal->hasErrors() && isset($rsvpVal->errors()['attendee_count']), 'Attending with 0 count rejected');

// Test 6: Malaysian IC validation, state code, and gender extraction (even=Female, odd=Male)
$icFemale = MalaysianIcHelper::parse('850505-10-1234');
assertTrue($icFemale['valid'] && $icFemale['gender'] === 'Female' && $icFemale['state'] === 'Selangor', 'Malaysian IC even last digit -> Female (Selangor)');

$icMale = MalaysianIcHelper::parse('800101-14-5567');
assertTrue($icMale['valid'] && $icMale['gender'] === 'Male' && $icMale['state'] === 'W.P. Kuala Lumpur', 'Malaysian IC odd last digit -> Male (KL)');

$icBadState = MalaysianIcHelper::parse('800101-19-5567');
assertTrue(!$icBadState['valid'], 'Invalid Malaysian state code 19 rejected');

$icBadFormat = MalaysianIcHelper::parse('800101145567');
assertTrue(!$icBadFormat['valid'], 'IC without dashes rejected');

// Test 7: Non-Malaysian passport mode
$passportValid = $convVal->validate([
    'affiliate_name' => '雪隆潮州会馆',
    'contact_name_zh' => '陈大明',
    'contact_name_en' => 'Tan Ta Ming',
    'contact_phone' => '012-3456789',
    'contact_email' => 'contact@example.com',
    'delegates' => [[
        'name_zh' => '张伟',
        'name_en' => 'ZHANG WEI',
        'id_type' => 'passport',
        'ic_number' => 'E12345678',
        'gender' => 'Male',
        'phone' => '+65 91234567',
        'affiliate_position' => '嘉宾',
        'convention_position' => '大会列席代表',
        'accommodation_type' => RegistrationCatalog::ACCOMMODATION_SELF,
        'activities' => ['act_12' => '参与', 'act_16' => '参与', 'act_18' => '参与'],
        'meals' => ['diet_type' => '荤食'],
    ]],
]);
assertTrue(!$convVal->hasErrors() && $passportValid['delegates'][0]['id_type'] === 'passport' && $passportValid['delegates'][0]['gender'] === 'Male', 'Non-Malaysian passport with manual gender passes');

// Test 8: FaceRecognitionService 64-dim L2 normalization & cosine similarity
$faceSvc = new FaceRecognitionService();
$v1 = $faceSvc->normalizeDescriptor(array_fill(0, 64, 0.5));
$v2 = $faceSvc->normalizeDescriptor(array_fill(0, 64, 0.9));
$vOpp = array_map(static fn(int $i): float => ($i % 2 === 0) ? 1.0 : -1.0, range(0, 63));
$v3 = $faceSvc->normalizeDescriptor($vOpp);
assertTrue($faceSvc->cosineSimilarity($v1, $v2) >= 0.99, 'Identical facial vectors cosine similarity >= 0.99');
assertTrue($faceSvc->cosineSimilarity($v1, $v3) < 0.2, 'Orthogonal facial vectors rejected (< 0.2)');

// Test 9: DuplicateDelegateDetector (within-batch & cross-batch IC + Name/Phone normalization)
$dedup = new \Teochew\Domain\DuplicateDelegateDetector();
$withinErrs = $dedup->detect([
    ['name_zh' => '陈大明', 'name_en' => 'TAN DA MING', 'ic_number' => '880101-10-5234', 'phone' => '012-3456789'],
    ['name_zh' => '陈小明', 'name_en' => 'TAN XIAO MING', 'ic_number' => '880101105234', 'phone' => '019-9999999'],
], []);
assertTrue(isset($withinErrs['delegates.1.ic_number']), 'Within-batch duplicate IC (dash-insensitive) rejected');

$existingDb = [[
    'ic_number' => '850202-14-1231',
    'normalized_ic' => '850202141231',
    'name_zh' => '林国强',
    'name_en' => 'LIM KOK KEONG',
    'phone' => '+6012-888 9999',
    'reference_no' => 'TC2027-0001',
    'affiliate_name' => '雪隆潮州会馆',
]];
$crossIcErrs = $dedup->detect([
    ['name_zh' => '林国强', 'name_en' => 'LIM KOK KEONG', 'ic_number' => '850202-14-1231', 'phone' => '011-0000000'],
], $existingDb);
assertTrue(isset($crossIcErrs['delegates.0.ic_number']) && str_contains($crossIcErrs['delegates.0.ic_number'], 'TC2027-0001'), 'Cross-batch duplicate IC blocked with reference_no');

$crossCompositeErrs = $dedup->detect([
    ['name_zh' => '林国强', 'name_en' => 'LIM KOK KEONG', 'ic_number' => 'A99887766', 'phone' => '0128889999'],
], $existingDb);
assertTrue(isset($crossCompositeErrs['delegates.0.phone']), 'Cross-batch duplicate Name+Phone (+60 vs 0) blocked');

$uniqueErrs = $dedup->detect([
    ['name_zh' => '黄美玲', 'name_en' => 'WONG MEI LING', 'ic_number' => '900505-10-2222', 'phone' => '016-7778888'],
], $existingDb);
assertTrue($uniqueErrs === [], 'Unique delegate passes anti-duplication detector');

echo "\nResults: {$passed} passed, {$failed} failed.\n";
exit($failed > 0 ? 1 : 0);
