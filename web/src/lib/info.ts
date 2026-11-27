/**
 * Circulitos de información (la "i").
 *
 * En cualquier pantalla, un <span class="info-i" data-info="texto"> muestra
 * un globito con la explicación: al pasar el mouse por encima o al tocarlo.
 * Si el circulito está adentro de una tarjeta que lleva a otra pantalla, tocar
 * la "i" NO navega: solo abre la explicación.
 *
 * El globito es uno solo y vive suelto en la página (no adentro de la
 * tarjeta), para que nunca quede cortado por el borde de la tarjeta.
 */
let globo: HTMLDivElement | null = null;
let duenio: HTMLElement | null = null;

function crearGlobo(): HTMLDivElement {
  if (globo) return globo;
  globo = document.createElement("div");
  globo.className = "info-globo";
  globo.setAttribute("role", "tooltip");
  globo.hidden = true;
  document.body.appendChild(globo);
  return globo;
}

function mostrar(boton: HTMLElement) {
  const g = crearGlobo();
  g.textContent = boton.dataset.info ?? "";
  g.hidden = false;
  duenio?.classList.remove("abierto");
  duenio = boton;
  boton.classList.add("abierto");

  const r = boton.getBoundingClientRect();
  const ancho = g.offsetWidth;
  const alto = g.offsetHeight;
  const margen = 8;
  let izquierda = r.left + r.width / 2 - ancho / 2;
  izquierda = Math.max(margen, Math.min(izquierda, window.innerWidth - ancho - margen));
  let arriba = r.bottom + 8;
  if (arriba + alto > window.innerHeight - margen) arriba = r.top - alto - 8;
  g.style.left = `${izquierda + window.scrollX}px`;
  g.style.top = `${arriba + window.scrollY}px`;
}

function ocultar() {
  if (globo) globo.hidden = true;
  duenio?.classList.remove("abierto");
  duenio = null;
}

export function activarInfos(raiz: ParentNode = document) {
  raiz.querySelectorAll<HTMLElement>(".info-i[data-info]").forEach((boton) => {
    boton.setAttribute("aria-label", boton.dataset.info ?? "Información");
    boton.addEventListener("mouseenter", () => mostrar(boton));
    boton.addEventListener("mouseleave", () => ocultar());
    boton.addEventListener("focus", () => mostrar(boton));
    boton.addEventListener("blur", () => ocultar());
    boton.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (duenio === boton && globo && !globo.hidden) ocultar();
      else mostrar(boton);
    });
  });
  document.addEventListener("click", ocultar);
  window.addEventListener("scroll", ocultar, { passive: true });
  window.addEventListener("resize", ocultar);
}
