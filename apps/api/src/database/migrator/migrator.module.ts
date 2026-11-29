import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database.module';

/** Migrator-only module (owner credential). AppModule must never import this. */
@Module({ imports: [DatabaseModule.forOwner()] })
export class MigratorModule {}
