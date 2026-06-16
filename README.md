# Sistema de Gestión MP 2026 — HHHA

Aplicación web para la gestión de **Mantención Preventiva y Correctiva** de los
equipos médicos críticos del **Hospital Hernán Henríquez Aravena**.

Construida sobre los datos reales de la *Programación MP 2026* (966 equipos) e
implementa el módulo de **Mantención Correctiva** especificado en
`especificacion-modulo-correctivo.html`.

## ▶️ Cómo ejecutarlo

Es una aplicación **100% cliente** (HTML + CSS + JavaScript, sin backend ni
instalación).

- **Opción rápida:** abre `index.html` en el navegador (doble clic).
- **Opción recomendada (persistencia garantizada):** publícala en un servidor o
  con GitHub Pages, o sírvela localmente:

  ```bash
  python3 -m http.server 8000
  # luego abre http://localhost:8000
  ```

  > Al abrir el archivo directamente (`file://`), algunos navegadores bloquean
  > `localStorage`. La app lo detecta y avisa; usa **Respaldar datos (JSON)** para
  > no perder el trabajo, o sírvela por HTTP.

## 🧭 Módulos

| Módulo | Qué hace |
|---|---|
| **📊 Tablero** | KPIs: operativos / no operativos / en servicio técnico, OT abiertas, MP del mes, bajas. |
| **🩺 Equipos** | Inventario de los 966 equipos con búsqueda y filtros (familia, servicio, estado). Ficha por equipo. |
| **🗓️ Carta MP** | Carta Gantt de preventivas (equipo × 12 meses). Click en una celda para registrar el resultado (`X`, `MP realizada`, `R`, `C2`, `C3`, `Baja`). |
| **🔧 Correctivos** | Expedientes de OT con el flujo completo de la especificación: reparación en terreno, línea de compra, y las 4 rutas (Repuestos · Visita técnica · Servicio técnico · Baja). |
| **📉 Bajas** | Histórico de equipos dados de baja (2023–2026). |
| **📚 Catálogos** | Listas compartidas: responsables, servicios, familias, marcas/proveedores, frecuencias, clasificaciones. |

## 🔧 Flujo correctivo (según la especificación)

Cada equipo abre un **expediente de OT** (folio SIGEM = raíz). El expediente
hereda la identidad del equipo y ofrece un **menú de acciones** que sugiere el
siguiente paso lógico ("registro en un clic"):

```
Reparar en terreno → ¿soluciona? Sí: cierra · No: deriva
Línea de compra    → cotización → OC (Informe Técnico si Trato Directo)
Ruta A Repuestos   → repara · cierra
Ruta B Visita      → reporte de servicio → ¿reparó?
Ruta C Servicio    → hoja de envío → retorno (guía) → ¿operativo?
Cerrar OT / Baja
```

Cuando corresponde, propone el **cruce con la carta** (`C2` en servicio técnico,
`C3` esperando repuestos, `Baja`) si el equipo tenía MP programada ese mes.

## 🗂️ Estructura

```
index.html      Shell de la aplicación
styles.css      Estilos (tema clínico)
app.js          Lógica: estado, vistas, formularios, flujo correctivo
assets/data.js  Datos semilla exportados del Excel (equipos, bajas, servicio, catálogos)
especificacion-modulo-correctivo.html   Especificación del módulo correctivo
```

## 💾 Datos y persistencia

- Los **datos semilla** (966 equipos, 91 bajas, 47 registros de servicio técnico,
  catálogos) provienen de `Programación MP 2026.xlsm` y viven en `assets/data.js`
  (solo lectura).
- Los **cambios del usuario** (nuevas OT, avances del expediente, ediciones de la
  carta) se guardan en `localStorage` del navegador.
- **Respaldar / Restaurar:** botones en la barra lateral para exportar e importar
  todo el estado como JSON.

---

*Equipamiento Clínico · HHHA — Sistema de Gestión MP 2026.*
