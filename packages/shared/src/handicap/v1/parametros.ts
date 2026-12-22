/**
 * Los números del hándicap v1, en un solo lugar. La página los lee de la respuesta de la API: ningún
 * texto los escribe a mano. El porqué de cada uno está en
 * `docs/handicap/INVESTIGACION_HANDICAP_V1.md`.
 */

export interface ParametrosV1 {
  /** Cuántas de las últimas fechas entran en el nivel. */
  readonly ventana: number;
  /** Fechas previas para dejar de ser provisorio. También desde cuándo rige el tope. */
  readonly minimoDeFechas: number;
  /** Qué parte de los puntos del día, de 0 a 100, tiene que ser de modalidades que ya tiró. */
  readonly minimoDelRecorrido: number;
  /** Qué parte de lo que falta para el máximo se da como ayuda, de 0 a 100. */
  readonly porcentajeDeAyuda: number;
  /** Cuánto puede subir el hándicap de una modalidad por torneo. */
  readonly topeDeSuba: number;
  /** Arqueros con historia en la modalidad para ajustar por la dificultad del día. */
  readonly minimoParaAjuste: number;
  /** Cuánto se achica el ajuste cuando hay pocos arqueros. */
  readonly contraccionDelAjuste: number;
}

export const PARAMETROS_V1: ParametrosV1 = {
  ventana: 6,
  minimoDeFechas: 3,
  minimoDelRecorrido: 50,
  porcentajeDeAyuda: 90,
  topeDeSuba: 3,
  minimoParaAjuste: 8,
  contraccionDelAjuste: 3,
};
