<?php
declare(strict_types=1);

namespace Teochew\Domain;

final class ConventionFormValidator extends AbstractFormValidator
{
    public function __construct(private readonly RegistrationFeeCalculator $calculator)
    {
    }

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function validate(array $input): array
    {
        $this->reset();

        $affiliateId = isset($input['affiliate_id']) && is_numeric($input['affiliate_id'])
            ? (int)$input['affiliate_id']
            : null;
        $affiliateName = $this->requireNonEmpty($input, 'affiliate_name', '属会名称', 180);
        $contactNameZh = $this->requireNonEmpty($input, 'contact_name_zh', '主要联系人中文姓名', 100);
        $contactNameEn = $this->requireNonEmpty($input, 'contact_name_en', '主要联系人英文姓名', 150);
        $contactPhone = $this->validatePhone(
            $this->cleanString($input['contact_phone'] ?? '', 40),
            'contact_phone',
            '联系手机号码'
        );
        $contactEmail = $this->cleanString($input['contact_email'] ?? '', 190);
        if ($contactEmail === '' || filter_var($contactEmail, FILTER_VALIDATE_EMAIL) === false) {
            $this->addError('contact_email', '请填写有效的通讯电邮');
        }

        $rawDelegates = $input['delegates'] ?? [];
        if (!is_array($rawDelegates) || count($rawDelegates) === 0) {
            $this->addError('delegates', '请至少添加一位报名代表');
            $rawDelegates = [];
        }

        $validPositions = RegistrationCatalog::conventionPositions();
        $validAccTypes = RegistrationCatalog::accommodationTypes();
        $validCheckins = array_keys(RegistrationCatalog::checkinDates());
        $validCheckouts = array_keys(RegistrationCatalog::checkoutDates());
        $activitiesCatalog = RegistrationCatalog::activities();
        $mealsCatalog = RegistrationCatalog::meals();

        $cleanDelegates = [];
        foreach ($rawDelegates as $index => $raw) {
            if (!is_array($raw)) {
                $this->addError("delegates.{$index}", '代表资料格式无效');
                continue;
            }
            $num = $index + 1;
            $prefix = "delegates.{$index}";

            $nameZh = $this->cleanString($raw['name_zh'] ?? '', 100);
            if ($nameZh === '') {
                $this->addError("{$prefix}.name_zh", "代表（{$num}）请填写中文全名");
            }
            $nameEn = $this->cleanString($raw['name_en'] ?? '', 150);
            if ($nameEn === '') {
                $this->addError("{$prefix}.name_en", "代表（{$num}）请填写英文全名（与身份证相同）");
            }
            $idType = $this->cleanString($raw['id_type'] ?? 'ic', 16);
            if (!in_array($idType, ['ic', 'passport'], true)) {
                $idType = 'ic';
            }
            $ic = $this->cleanString($raw['ic_number'] ?? '', 40);
            $gender = $this->cleanString($raw['gender'] ?? '', 10);

            if ($idType === 'ic') {
                if ($ic === '') {
                    $this->addError("{$prefix}.ic_number", "代表（{$num}）请填写马来西亚身份证号码（YYMMDD-XX-YYYY）");
                } else {
                    $parsedIc = MalaysianIcHelper::parse($ic);
                    if (!$parsedIc['valid']) {
                        $this->addError("{$prefix}.ic_number", "代表（{$num}）" . (string)$parsedIc['error']);
                    } else {
                        $ic = $parsedIc['normalized'];
                        // Auto-extract gender from Malaysian IC last digit (even=Female, odd=Male)
                        $gender = (string)$parsedIc['gender'];
                    }
                }
            } else {
                $ic = strtoupper($ic);
                if ($ic === '' || !preg_match('/^[A-Z0-9\-]{5,24}$/', $ic)) {
                    $this->addError("{$prefix}.ic_number", "代表（{$num}）请填写有效的护照号码（5–24 位字母或数字）");
                }
                if (!in_array($gender, ['Male', 'Female'], true)) {
                    $this->addError("{$prefix}.gender", "代表（{$num}）请选择性别");
                }
            }
            if (!in_array($gender, ['Male', 'Female'], true)) {
                $gender = 'Male';
            }
            $phone = $this->validatePhone(
                $this->cleanString($raw['phone'] ?? '', 40),
                "{$prefix}.phone",
                "代表（{$num}）手机号码"
            );
            $delegateEmail = strtolower($this->cleanString($raw['email'] ?? '', 190));
            $isExistingLegacyDelegate = !empty($raw['id']);
            if ($delegateEmail === '') {
                if (!$isExistingLegacyDelegate) {
                    $this->addError("{$prefix}.email", "代表（{$num}）请填写个人电邮地址");
                }
            } elseif (filter_var($delegateEmail, FILTER_VALIDATE_EMAIL) === false) {
                $this->addError("{$prefix}.email", "代表（{$num}）个人电邮格式无效");
            }
            $affPos = $this->cleanString($raw['affiliate_position'] ?? '', 120);
            $convPos = $this->cleanString($raw['convention_position'] ?? '', 100);
            if (!in_array($convPos, $validPositions, true)) {
                $this->addError("{$prefix}.convention_position", "代表（{$num}）请选择有效的大会职位");
            }

            $accType = $this->cleanString($raw['accommodation_type'] ?? '', 60);
            if ($accType === RegistrationCatalog::ACCOMMODATION_BOOKED_LEGACY) {
                $accType = RegistrationCatalog::ACCOMMODATION_BOOKED;
            }
            if (!in_array($accType, $validAccTypes, true)) {
                $this->addError("{$prefix}.accommodation_type", "代表（{$num}）请选择住宿安排");
            }

            $hotelPackage = null;
            $roommateName = $this->cleanString($raw['roommate_name'] ?? '', 160);
            if ($accType === RegistrationCatalog::ACCOMMODATION_SELF) {
                $roommateName = '';
            }
            $checkinDate = null;
            $checkoutDate = null;
            $nights = 0;

            if ($accType !== RegistrationCatalog::ACCOMMODATION_SELF && in_array($accType, $validAccTypes, true)) {
                $pkgCode = RegistrationCatalog::resolveHotelCode($this->cleanString($raw['hotel_package'] ?? '', 120));
                if ($pkgCode === null) {
                    $this->addError("{$prefix}.hotel_package", "代表（{$num}）请选择酒店配套");
                } else {
                    $hotelPackage = RegistrationCatalog::hotelPackages()[$pkgCode]['label'];
                }

                $checkinDate = $this->cleanString($raw['checkin_date'] ?? '', 20);
                if (!in_array($checkinDate, $validCheckins, true)) {
                    $this->addError("{$prefix}.checkin_date", "代表（{$num}）请选择入住日期");
                }

                $checkoutDate = $this->cleanString($raw['checkout_date'] ?? '', 20);
                if (!in_array($checkoutDate, $validCheckouts, true)) {
                    $this->addError("{$prefix}.checkout_date", "代表（{$num}）请选择退房日期");
                }

                if ($checkinDate !== '' && $checkoutDate !== '') {
                    if ($checkoutDate < $checkinDate) {
                        $this->addError("{$prefix}.checkout_date", "代表（{$num}）退房日期不能早于入住日期");
                    } else {
                        $nights = $this->calculator->calculateNights($checkinDate, $checkoutDate);
                    }
                }
            }

            $rawActivities = is_array($raw['activities'] ?? null) ? $raw['activities'] : [];
            $cleanActivities = [];
            foreach ($activitiesCatalog as $act) {
                $val = $this->cleanString($rawActivities[$act['id']] ?? '不参与', 10);
                $cleanActivities[$act['id']] = ($val === '参与') ? '参与' : '不参与';
            }
            // Mutual exclusion: enforce both explicit exclusive_group AND same-day, same-time slot conflicts
            $seenGroups = [];
            $seenTimeSlots = [];
            foreach ($activitiesCatalog as $act) {
                $actId = (string)$act['id'];
                if (($cleanActivities[$actId] ?? '不参与') !== '参与') {
                    continue;
                }
                $label = (string)($act['label'] ?? $actId);
                $seq = (int)($act['seq'] ?? 0);
                $shortTag = $seq > 0 ? "（{$seq}）" : $actId;

                $exGroup = trim((string)($act['exclusive_group'] ?? ''));
                if ($exGroup !== '') {
                    if (isset($seenGroups[$exGroup])) {
                        $this->addError(
                            "{$prefix}.activities",
                            "代表（{$num}）{$seenGroups[$exGroup]} 与 {$shortTag} 为互斥活动，每人只限选择参加其中一个"
                        );
                    } else {
                        $seenGroups[$exGroup] = $shortTag;
                    }
                }

                if (preg_match('/(\d+月\d+日)[^0-9]*?(\d{1,2})[.:](\d{2})\s*([AP])\.?M\.?/iu', $label, $tm) === 1) {
                    $slotKey = $tm[1] . '|' . ((int)$tm[2]) . ':' . $tm[3] . strtoupper($tm[4]) . 'M';
                    if (isset($seenTimeSlots[$slotKey])) {
                        $this->addError(
                            "{$prefix}.activities",
                            "代表（{$num}）{$seenTimeSlots[$slotKey]} 与 {$shortTag} 处于同一日期与时段（{$tm[1]} {$tm[2]}:{$tm[3]} " . strtoupper($tm[4]) . ".M.），不可同时报名"
                        );
                    } else {
                        $seenTimeSlots[$slotKey] = $shortTag;
                    }
                }
            }

            $rawMeals = is_array($raw['meals'] ?? null) ? $raw['meals'] : [];
            $cleanMeals = [];
            foreach ($mealsCatalog as $meal) {
                $defaultOpt = $meal['options'][0];
                $val = $this->cleanString($rawMeals[$meal['id']] ?? $defaultOpt, 20);
                if (!in_array($val, $meal['options'], true)) {
                    $val = $defaultOpt;
                }
                $cleanMeals[$meal['id']] = $val;
            }

            $faceDesc = null;
            if (is_array($raw['face_descriptor'] ?? null) && count($raw['face_descriptor']) === 64) {
                $vec = [];
                $normSq = 0.0;
                $okVec = true;
                foreach ($raw['face_descriptor'] as $val) {
                    if (!is_numeric($val)) {
                        $okVec = false;
                        break;
                    }
                    $f = (float)$val;
                    $vec[] = $f;
                    $normSq += $f * $f;
                }
                $norm = sqrt($normSq);
                if ($okVec && $norm > 1e-6) {
                    $faceDesc = array_map(static fn(float $x): float => round($x / $norm, 6), $vec);
                }
            }

            $cleanDelegates[] = [
                'sort_order' => $num,
                'name_zh' => $nameZh,
                'name_en' => $nameEn,
                'gender' => $gender,
                'id_type' => $idType,
                'ic_number' => $ic,
                'phone' => $phone,
                'email' => $delegateEmail,
                'affiliate_position' => $affPos,
                'convention_position' => $convPos,
                'accommodation_type' => $accType,
                'hotel_package' => $hotelPackage,
                'roommate_name' => $roommateName !== '' ? $roommateName : null,
                'checkin_date' => $checkinDate,
                'checkout_date' => $checkoutDate,
                'nights' => $nights,
                'arrival_flight' => $this->cleanString($raw['arrival_flight'] ?? '', 80),
                'arrival_date' => $this->cleanString($raw['arrival_date'] ?? '', 32),
                'arrival_time' => $this->cleanString($raw['arrival_time'] ?? '', 32),
                'departure_flight' => $this->cleanString($raw['departure_flight'] ?? '', 80),
                'departure_date' => $this->cleanString($raw['departure_date'] ?? '', 32),
                'departure_time' => $this->cleanString($raw['departure_time'] ?? '', 32),
                'activities' => $cleanActivities,
                'meals' => $cleanMeals,
                'face_descriptor' => $faceDesc,
            ];
        }

        $overrides = is_array($input['fee_overrides'] ?? null) ? $input['fee_overrides'] : [];
        $summary = $this->calculator->calculateSummary($cleanDelegates, $overrides);

        return [
            'affiliate_id' => $affiliateId,
            'affiliate_name' => $affiliateName,
            'contact_name_zh' => $contactNameZh,
            'contact_name_en' => $contactNameEn,
            'contact_phone' => $contactPhone,
            'contact_email' => $contactEmail,
            'remarks' => $this->cleanString($input['remarks'] ?? '', 2000),
            'delegates' => $cleanDelegates,
            'summary' => $summary,
        ];
    }
}
