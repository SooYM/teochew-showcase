<?php
declare(strict_types=1);

namespace Teochew\Services;

use Teochew\Domain\RegistrationCatalog;

final class CsvExportService
{
    /** @param list<array<string, mixed>> $registrations */
    public function exportRegistrations(array $registrations): string
    {
        $headers = [
            '报名编号', '属会名称', '主要联系人(中)', '主要联系人(英)', '联系手机', '通讯电邮',
            '马潮联会常委', '马潮联青中委', '马潮联妇中委', '列席代表', '总代表人数',
            '报名费(RM)', 'A1晚数', 'A2晚数', 'B1晚数', 'B2晚数', '酒店住宿费(RM)', '总费用(RM)',
            '汇款单据', '状态', '提交时间',
        ];
        $rows = [];
        foreach ($registrations as $r) {
            $rows[] = [
                $r['reference_no'],
                $r['affiliate_name'],
                $r['contact_name_zh'],
                $r['contact_name_en'],
                $r['contact_phone'],
                $r['contact_email'],
                $r['count_central_committee'],
                $r['count_youth_committee'],
                $r['count_women_committee'],
                $r['count_observers'],
                $r['count_total_delegates'],
                $r['registration_fee_rm'],
                $r['hotel_a1_nights'],
                $r['hotel_a2_nights'],
                $r['hotel_b1_nights'],
                $r['hotel_b2_nights'],
                $r['hotel_fee_rm'],
                $r['grand_total_rm'],
                $r['receipt_original_name'] ?: '未上传',
                $r['status'],
                $r['created_at'],
            ];
        }
        return $this->toCsv($headers, $rows);
    }

    /** @param list<array<string, mixed>> $delegates */
    public function exportDelegates(array $delegates): string
    {
        $activities = RegistrationCatalog::activities();
        $meals = RegistrationCatalog::meals();

        $headers = [
            '报名编号', '属会名称', '序号', '中文全名', '英文全名', '性别', '证件类型', '身份证/护照号码', '手机号码',
            '属会职位', '大会职位', '住宿', '酒店配套', '同房代表', '入住日期', '退房日期', '天数(晚)',
            '抵达班机', '抵达日期', '抵达时间', '回程班机', '回程日期', '回程时间',
        ];
        foreach ($activities as $a) {
            $headers[] = '活动' . $a['seq'] . ':' . $a['label'];
        }
        foreach ($meals as $m) {
            $headers[] = '膳食:' . $m['label'];
        }

        $rows = [];
        foreach ($delegates as $d) {
            $row = [
                $d['reference_no'] ?? '',
                $d['affiliate_name'] ?? '',
                $d['sort_order'] ?? '',
                $d['name_zh'] ?? '',
                $d['name_en'] ?? '',
                $d['gender'] ?? '',
                (($d['id_type'] ?? 'ic') === 'passport') ? '护照 Passport' : '身份证 IC',
                $d['ic_number'] ?? '',
                $d['phone'] ?? '',
                $d['affiliate_position'] ?? '',
                $d['convention_position'] ?? '',
                $d['accommodation_type'] ?? '',
                $d['hotel_package'] ?? '',
                $d['roommate_name'] ?? '',
                $d['checkin_date'] ?? '',
                $d['checkout_date'] ?? '',
                $d['nights'] ?? 0,
                $d['arrival_flight'] ?? '',
                $d['arrival_date'] ?? '',
                $d['arrival_time'] ?? '',
                $d['departure_flight'] ?? '',
                $d['departure_date'] ?? '',
                $d['departure_time'] ?? '',
            ];
            $actMap = is_array($d['activities'] ?? null) ? $d['activities'] : [];
            foreach ($activities as $a) {
                $row[] = $actMap[$a['id']] ?? '不参与';
            }
            $mealMap = is_array($d['meals'] ?? null) ? $d['meals'] : [];
            foreach ($meals as $m) {
                $row[] = $mealMap[$m['id']] ?? '';
            }
            $rows[] = $row;
        }
        return $this->toCsv($headers, $rows);
    }

    /** @param list<array<string, mixed>> $rsvps */
    public function exportEventRsvps(array $rsvps): string
    {
        $headers = ['编号', '活动代码', '中文姓名', '英文姓名', '代表单位', '职称', '联系手机', '是否出席', '出席人数', '提交时间'];
        $rows = [];
        foreach ($rsvps as $r) {
            $rows[] = [
                $r['reference_no'],
                $r['event_code'],
                $r['name_zh'],
                $r['name_en'],
                $r['organization'],
                $r['title'],
                $r['phone'],
                ((int)$r['attending'] === 1) ? '出席' : '不出席',
                $r['attendee_count'],
                $r['created_at'],
            ];
        }
        return $this->toCsv($headers, $rows);
    }

    /**
     * @param list<string> $headers
     * @param list<list<mixed>> $rows
     */
    private function toCsv(array $headers, array $rows): string
    {
        $fp = fopen('php://temp', 'r+');
        if ($fp === false) {
            return '';
        }
        fputcsv($fp, $headers);
        foreach ($rows as $row) {
            fputcsv($fp, array_map(static fn(mixed $v): string => (string)($v ?? ''), $row));
        }
        rewind($fp);
        $csv = stream_get_contents($fp);
        fclose($fp);
        return is_string($csv) ? $csv : '';
    }
}
