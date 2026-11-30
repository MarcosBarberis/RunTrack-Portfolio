/*
  Consulta de solo lectura: muestra qué migraciones tiene registradas la base
  y el tipo de las columnas que tocan las migraciones de abril de 2026.
  No modifica nada.
*/
SELECT [MigrationId], [ProductVersion]
FROM [__EFMigrationsHistory]
ORDER BY [MigrationId];

SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, NUMERIC_PRECISION, NUMERIC_SCALE
FROM INFORMATION_SCHEMA.COLUMNS
WHERE (TABLE_NAME = 'WorkoutLogs' AND COLUMN_NAME = 'DurationMin')
   OR (TABLE_NAME = 'PlannedWorkouts' AND COLUMN_NAME = 'TargetDurationMin');

SELECT MAX([Rpe]) AS RpeMaximo, COUNT(*) AS Registros FROM [WorkoutLogs];
