/*
  Etapa 2 (cuentas) — PARTE 2 de 2: índices y registro de la migración.
  Ejecutar después de la parte 1. Es idempotente.
*/
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Runners_Email' AND [object_id] = OBJECT_ID(N'dbo.Runners'))
    CREATE UNIQUE INDEX [IX_Runners_Email] ON [Runners] ([Email]) WHERE [Email] IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Runners_GoogleSubject' AND [object_id] = OBJECT_ID(N'dbo.Runners'))
    CREATE UNIQUE INDEX [IX_Runners_GoogleSubject] ON [Runners] ([GoogleSubject]) WHERE [GoogleSubject] IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_AuthCodes_Email_Purpose_CreatedAtUtc' AND [object_id] = OBJECT_ID(N'dbo.AuthCodes'))
    CREATE INDEX [IX_AuthCodes_Email_Purpose_CreatedAtUtc] ON [AuthCodes] ([Email], [Purpose], [CreatedAtUtc]);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Coaches_Email' AND [object_id] = OBJECT_ID(N'dbo.Coaches'))
    CREATE UNIQUE INDEX [IX_Coaches_Email] ON [Coaches] ([Email]) WHERE [Email] IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Coaches_GoogleSubject' AND [object_id] = OBJECT_ID(N'dbo.Coaches'))
    CREATE UNIQUE INDEX [IX_Coaches_GoogleSubject] ON [Coaches] ([GoogleSubject]) WHERE [GoogleSubject] IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Coaches_LegacyUsername' AND [object_id] = OBJECT_ID(N'dbo.Coaches'))
    CREATE UNIQUE INDEX [IX_Coaches_LegacyUsername] ON [Coaches] ([LegacyUsername]) WHERE [LegacyUsername] IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM [__EFMigrationsHistory] WHERE [MigrationId] = N'20261022120000_AddAccounts')
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261022120000_AddAccounts', N'8.0.11');

COMMIT;
