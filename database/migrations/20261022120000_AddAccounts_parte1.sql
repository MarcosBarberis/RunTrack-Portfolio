/*
  Etapa 2 (cuentas) — PARTE 1 de 2: columnas y tablas.
  Versión para herramientas que no entienden "GO" (por ejemplo, el gestor SQL web de somee.com).
  Ejecutar primero esta parte y después 20261022120000_AddAccounts_parte2.sql.
  Solo agrega; es idempotente.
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
