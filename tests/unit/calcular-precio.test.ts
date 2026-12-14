import { describe, expect, test } from 'vitest';
import { CATALOGO, calcularPrecio } from '../../src/catalogo';

describe('calcularPrecio (003)', () => {
  test('CA-1: calcula precio de café como gramos * precioPorGramo + precioBase', () => {
    expect(
      calcularPrecio({
        gramos: 18,
        precio_por_gramo: 140,
        precio_base: 2500,
      }),
    ).toBe(5020);

    expect(
      calcularPrecio({
        gramos: 25,
        precio_por_gramo: 240,
        precio_base: 3200,
      }),
    ).toBe(9200);
  });

  test('CA-2: calcula precio fijo de pastelería cuando no hay gramos', () => {
    expect(
      calcularPrecio({
        gramos: null,
        precio_por_gramo: 0,
        precio_base: 2500,
      }),
    ).toBe(2500);

    expect(
      calcularPrecio({
        gramos: null,
        precio_por_gramo: 0,
        precio_base: 4200,
      }),
    ).toBe(4200);
  });

  test('CA-3: calcula correctamente cuando precios vienen como string numérico', () => {
    expect(
      calcularPrecio({
        gramos: 18,
        precio_por_gramo: '140',
        precio_base: '2500',
      }),
    ).toBe(5020);

    expect(
      calcularPrecio({
        gramos: 25,
        precio_por_gramo: '240',
        precio_base: '3200',
      }),
    ).toBe(9200);
  });

  test('CA-4: normaliza valores nulos o ausentes sin producir NaN', () => {
    expect(
      calcularPrecio({
        gramos: null,
        precio_por_gramo: 0,
        precio_base: 0,
      }),
    ).toBe(0);

    const resultado = calcularPrecio({
      gramos: null,
      precio_por_gramo: undefined as unknown as number,
      precio_base: undefined as unknown as number,
    });

    expect(Number.isFinite(resultado)).toBe(true);
    expect(resultado).toBe(0);
  });

  test('CA-5: calcula el precio correcto para los productos del catálogo sembrado', () => {
    const precios = CATALOGO.map((producto) => ({
      nombre: producto.nombre,
      precio: calcularPrecio(producto),
    }));

    expect(precios).toHaveLength(20);
    expect(precios).toContainEqual({ nombre: 'Espresso Pocillo Brasil', precio: 5020 });
    expect(precios).toContainEqual({ nombre: 'Espresso Taza grande Etiopía', precio: 11140 });
    expect(precios).toContainEqual({ nombre: 'Filtrado Pocillo Brasil', precio: 4040 });
    expect(precios).toContainEqual({ nombre: 'Filtrado Taza grande Etiopía', precio: 9200 });
    expect(precios).toContainEqual({ nombre: 'Muffin de chocolate', precio: 2500 });
    expect(precios).toContainEqual({ nombre: 'Porción de torta selva negra', precio: 4200 });
  });
});
