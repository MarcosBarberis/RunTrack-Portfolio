/* Solo lectura: confirma las columnas de la migración AddSelfRegisteredFieldsToWorkoutLog. */
SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE, IS_NULLABLE
FROM INFORMATION_SCHEMA.COLUMNS
WHERE (TABLE_NAME = 'WorkoutLogs' AND COLUMN_NAME IN ('IsSelfRegistered', 'SelfRegisteredTitle'))
   OR (TABLE_NAME = 'Attendances' AND COLUMN_NAME = 'Note')
ORDER BY TABLE_NAME, COLUMN_NAME;
