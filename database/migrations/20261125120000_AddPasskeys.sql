/*
  Migración 20261125120000_AddPasskeys (ingreso con Face ID / huella)

  - Solo crea una tabla nueva: Passkeys.
  - No modifica ni borra datos existentes. Es idempotente.
  - No usa "GO": se puede ejecutar de una vez en el gestor SQL web de somee.com.

  Ejecutar ANTES de desplegar la versión de la API que la usa.
*/
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;

IF OBJECT_ID(N'dbo.Passkeys', N'U') IS NULL
    CREATE TABLE [Passkeys] (
        [Id] int NOT NULL IDENTITY(1, 1),
        [RunnerId] int NULL,
        [CoachId] int NULL,
        [CredentialId] nvarchar(450) NOT NULL,
        [PublicKey] varbinary(max) NOT NULL,
        [Algorithm] int NOT NULL,
        [SignCount] bigint NOT NULL,
        [Name] nvarchar(80) NOT NULL,
        [CreatedAtUtc] datetime2 NOT NULL,
        [LastUsedAtUtc] datetime2 NULL,
        CONSTRAINT [PK_Passkeys] PRIMARY KEY ([Id])
    );

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Passkeys_CoachId' AND [object_id] = OBJECT_ID(N'dbo.Passkeys'))
    CREATE INDEX [IX_Passkeys_CoachId] ON [Passkeys] ([CoachId]);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Passkeys_CredentialId' AND [object_id] = OBJECT_ID(N'dbo.Passkeys'))
    CREATE UNIQUE INDEX [IX_Passkeys_CredentialId] ON [Passkeys] ([CredentialId]);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE [name] = N'IX_Passkeys_RunnerId' AND [object_id] = OBJECT_ID(N'dbo.Passkeys'))
    CREATE INDEX [IX_Passkeys_RunnerId] ON [Passkeys] ([RunnerId]);

IF NOT EXISTS (SELECT 1 FROM [__EFMigrationsHistory] WHERE [MigrationId] = N'20261125120000_AddPasskeys')
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261125120000_AddPasskeys', N'8.0.11');

COMMIT;

SELECT 'ok' AS Resultado;
