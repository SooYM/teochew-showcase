<?php
declare(strict_types=1);

namespace TeochewShowcase\Database;

use PDO;
use RuntimeException;

final class SchemaMigrator
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly string $schemaPath
    ) {
    }

    public function migrate(): void
    {
        if (!is_file($this->schemaPath)) {
            throw new RuntimeException('Schema file missing: ' . $this->schemaPath);
        }
        $sql = file_get_contents($this->schemaPath);
        if ($sql === false) {
            throw new RuntimeException('Unable to read schema file.');
        }
        $statements = array_filter(
            array_map('trim', explode(';', $sql)),
            static fn(string $stmt): bool => $stmt !== '' && !preg_match('/^(--\s*[^\n]*\s*)+$/', $stmt)
        );
        foreach ($statements as $statement) {
            $this->pdo->exec($statement);
        }
    }
}
