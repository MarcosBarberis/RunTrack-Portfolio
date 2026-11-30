/*
  Migración 20261022120000_AddAccounts (etapa 2: cuentas con correo, contraseña y Google)

  - Solo AGREGA: 5 columnas opcionales en Runners y las tablas Coaches y AuthCodes.
  - No modifica ni borra datos existentes.
  - Es idempotente: si se ejecuta dos veces, la segunda no hace nada.
  - Registra la migración en __EFMigrationsHistory para que EF la considere aplicada.

  Ejecutar ANTES de desplegar la versión de la API que la usa.
*/
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM [__EFMigrationsHistory] WHERE [MigrationId] = N'20261022120000_AddAccounts')
BEGIN
    IF COL_LENGTH(N'dbo.Runners', N'Email') IS NULL
        ALTER TABLE [Runners] ADD [Email] nvarchar(256) NULL;
    IF COL_LENGTH(N'dbo.Runners', N'EmailVerifiedAtUtc') IS NULL
        ALTER TABLE [Runners] ADD [EmailVerifiedAtUtc] datetime2 NULL;
    IF COL_LENGTH(N'dbo.Runners', N'GoogleSubject') IS NULL
        ALTER TABLE [Runners] ADD [GoogleSubject] nvarchar(64) NULL;
    IF COL_LENGTH(N'dbo.Runners', N'LastLoginAtUtc') IS NULL
        ALTER TABLE [Runners] ADD [LastLoginAtUtc] datetime2 NULL;
    IF COL_LENGTH(N'dbo.Runners', N'PasswordHash') IS NULL
        ALTER TABLE [Runners] ADD [PasswordHash] nvarchar(100) NULL;

    IF OBJECT_ID(N'dbo.AuthCodes', N'U') IS NULL
        CREATE TABLE [AuthCodes] (
            [Id] int NOT NULL IDENTITY(1, 1),
            [Purpose] nvarchar(32) NOT NULL,
            [Email] nvarchar(256) NOT NULL,
            [RunnerId] int NULL,
            [CoachId] int NULL,
            [CodeHash] nvarchar(100) NOT NULL,
            [Attempts] int NOT NULL,
            [CreatedAtUtc] datetime2 NOT NULL,
            [ExpiresAtUtc] datetime2 NOT NULL,
            [ConsumedAtUtc] datetime2 NULL,
            CONSTRAINT [PK_AuthCodes] PRIMARY KEY ([Id])
        );

    IF OBJECT_ID(N'dbo.Coaches', N'U') IS NULL
        CREATE TABLE [Coaches] (
            [Id] int NOT NULL IDENTITY(1, 1),
            [FullName] nvarchar(200) NOT NULL,
            [IsActive] bit NOT NULL,
            [CreatedAtUtc] datetime2 NOT NULL,
            [LegacyUsername] nvarchar(100) NULL,
            [Email] nvarchar(256) NULL,
            [EmailVerifiedAtUtc] datetime2 NULL,
            [PasswordHash] nvarchar(100) NULL,
            [GoogleSubject] nvarchar(64) NULL,
            [LastLoginAtUtc] datetime2 NULL,
            CONSTRAINT [PK_Coaches] PRIMARY KEY ([Id])
        );
END;
COMMIT;
GO

-- Los índices van en un lote aparte porque las columnas recién creadas
-- no son visibles en el mismo lote. Los índices filtrados requieren QUOTED_IDENTIFIER ON.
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
GO
