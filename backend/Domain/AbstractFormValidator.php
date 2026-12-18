<?php
declare(strict_types=1);

namespace Teochew\Domain;

abstract class AbstractFormValidator
{
    /** @var array<string, string> */
    protected array $errors = [];

    /**
     * @param array<string, mixed> $input
     * @return array<string, mixed> Sanitized data
     */
    abstract public function validate(array $input): array;

    public function hasErrors(): bool
    {
        return $this->errors !== [];
    }

    /** @return array<string, string> */
    public function errors(): array
    {
        return $this->errors;
    }

    protected function reset(): void
    {
        $this->errors = [];
    }

    protected function addError(string $field, string $message): void
    {
        if (!isset($this->errors[$field])) {
            $this->errors[$field] = $message;
        }
    }

    protected function cleanString(mixed $value, int $maxLength = 255): string
    {
        if (!is_string($value) && !is_numeric($value)) {
            return '';
        }
        $str = trim((string)$value);
        if (mb_strlen($str) > $maxLength) {
            return mb_substr($str, 0, $maxLength);
        }
        return $str;
    }

    protected function requireNonEmpty(array $input, string $key, string $label, int $maxLength = 150): string
    {
        $val = $this->cleanString($input[$key] ?? '', $maxLength);
        if ($val === '') {
            $this->addError($key, "请填写{$label}");
        }
        return $val;
    }

    protected function validatePhone(string $phone, string $fieldKey, string $label): string
    {
        if ($phone === '') {
            $this->addError($fieldKey, "请填写{$label}");
            return '';
        }
        if (!preg_match('/^[0-9+\-\s()]{7,25}$/', $phone)) {
            $this->addError($fieldKey, "{$label}格式不正确");
        }
        return $phone;
    }
}
