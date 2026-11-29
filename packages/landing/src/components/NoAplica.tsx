/**
 * «—» con nombre accesible (`FE-51`, `FE-53`): en campo y 3D la `X` no existe, no es un cero.
 * Un «0» diría que no sacó ninguna; un «—» sin nombre, el lector de pantalla lo lee como «guion».
 */
export function NoAplica() {
  return (
    <span role="img" aria-label="No aplica" title="Sólo existe en 18 m y aire libre">
      —
    </span>
  );
}
