/**
 * `@bal/shared/handicap`: entrada aparte del índice del dominio, para que el módulo se pueda sacar
 * y para que ningún bundle lo cargue sin pedirlo.
 */

export * from './contrato.js';
export * from './v1/motor.js';
export * from './v1/parametros.js';
