/*
  Reparación previa a la etapa 2. Alinea la base de producción con el código sin perder datos.
  Ejecutar ANTES de 20261022120000_AddAccounts. Es idempotente: si ya está todo bien, no hace nada.

  1) Registra en __EFMigrationsHistory la migración AddSelfRegisteredFieldsToWorkoutLog,
     solo si sus columnas ya existen (se agregaron a mano y no quedaron registradas).
  2) Convierte DurationMin y TargetDurationMin de int a decimal(18,2) si siguen como int.
     Es una conversión que amplía el tipo: los valores existentes se conservan.
*/
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;

IF COL_LENGTH(N'dbo.WorkoutLogs', N'IsSelfRegistered') IS NOT NULL
   AND COL_LENGTH(N'dbo.WorkoutLogs', N'SelfRegisteredTitle') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM [__EFMigrationsHistory] WHERE [MigrationId] = N'20260511223959_AddSelfRegisteredFieldsToWorkoutLog')
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20260511223959_AddSelfRegisteredFieldsToWorkoutLog', N'8.0.11');

IF EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_NAME = 'WorkoutLogs' AND COLUMN_NAME = 'DurationMin' AND DATA_TYPE = 'int')
    ALTER TABLE [WorkoutLogs] ALTER COLUMN [DurationMin] decimal(18,2) NOT NULL;

IF EXISTS (SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
           WHERE TABLE_NAME = 'PlannedWorkouts' AND COLUMN_NAME = 'TargetDurationMin' AND DATA_TYPE = 'int')
    ALTER TABLE [PlannedWorkouts] ALTER COLUMN [TargetDurationMin] decimal(18,2) NULL;

COMMIT;

SELECT 'ok' AS Resultado;
