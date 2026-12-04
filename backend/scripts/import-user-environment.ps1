# A PowerShell process inherits its parent's environment block. It does not
# automatically refresh from the Windows user environment after the parent was
# started, so copy configured values into this process only when absent.
# Values stay in memory and are never written to disk or printed.
$SolanaHiveUserEnvironmentNames = @(
  "API_SECRET",
  "OPENBOT_RELAY_KEY",
  "OPENBOT_CHAT_ACCESS_KEY",
  "DATA_DIR",
  "DB_FILE",
  "SOLANA_HIVE_PERSISTENT_STORAGE_CONFIRMED"
)

foreach ($SolanaHiveName in $SolanaHiveUserEnvironmentNames) {
  if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($SolanaHiveName, "Process"))) {
    $SolanaHiveUserValue = [Environment]::GetEnvironmentVariable($SolanaHiveName, "User")
    if (-not [string]::IsNullOrWhiteSpace($SolanaHiveUserValue)) {
      [Environment]::SetEnvironmentVariable($SolanaHiveName, $SolanaHiveUserValue, "Process")
    }
  }
}

Remove-Variable SolanaHiveName, SolanaHiveUserValue, SolanaHiveUserEnvironmentNames -ErrorAction SilentlyContinue
