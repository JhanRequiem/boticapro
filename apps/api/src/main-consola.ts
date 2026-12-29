import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConsolaModule } from './consola/consola.module.js';

const app = await NestFactory.create(ConsolaModule);
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3001);
