import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Button } from './ui.js';

/** El botón que espera una respuesta: deshabilitado y anunciado como ocupado. */

afterEach(() => {
  cleanup();
});

describe('Button ocupado', () => {
  it('queda deshabilitado y avisa que está trabajando', () => {
    render(<Button ocupado>Guardando…</Button>);

    const boton = screen.getByRole('button', { name: 'Guardando…' });
    expect(boton).toHaveProperty('disabled', true);
    expect(boton.getAttribute('aria-busy')).toBe('true');
  });

  it('sin ocupado no lleva aria-busy', () => {
    render(<Button>Guardar</Button>);

    expect(screen.getByRole('button').getAttribute('aria-busy')).toBeNull();
  });
});
