<?php
declare(strict_types=1);

namespace Teochew\Domain;

final class EventRsvpValidator extends AbstractFormValidator
{
    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed>
     */
    public function validate(array $input): array
    {
        $this->reset();

        $eventCode = $this->cleanString($input['event_code'] ?? '', 32);
        if (!array_key_exists($eventCode, RegistrationCatalog::subEvents())) {
            $this->addError('event_code', '无效的活动类型');
        }

        $nameZh = $this->requireNonEmpty($input, 'name_zh', '中文姓名', 100);
        $nameEn = $this->requireNonEmpty($input, 'name_en', '英文姓名', 150);
        $organization = $this->requireNonEmpty($input, 'organization', '代表单位', 180);
        $title = $this->requireNonEmpty($input, 'title', '职称', 120);
        $phone = $this->validatePhone(
            $this->cleanString($input['phone'] ?? '', 40),
            'phone',
            '联系手机号码'
        );

        $attendingRaw = $input['attending'] ?? true;
        $attending = filter_var($attendingRaw, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        if ($attending === null) {
            $attending = ((string)$attendingRaw === '1' || $attendingRaw === '出席');
        }

        $count = 0;
        if ($attending) {
            $count = isset($input['attendee_count']) && is_numeric($input['attendee_count'])
                ? (int)$input['attendee_count']
                : 0;
            if ($count < 1 || $count > 500) {
                $this->addError('attendee_count', '出席人数须为 1 至 500 之间的整数');
            }
        }

        return [
            'event_code' => $eventCode,
            'name_zh' => $nameZh,
            'name_en' => $nameEn,
            'organization' => $organization,
            'title' => $title,
            'phone' => $phone,
            'attending' => $attending ? 1 : 0,
            'attendee_count' => $attending ? $count : 0,
        ];
    }
}
