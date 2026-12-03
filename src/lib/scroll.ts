// La app no desplaza la ventana sino un contenedor interior (para que la
// cabecera y la barra inferior queden fijas). window.scrollTo no lo mueve:
// hay que mover ese contenedor.
export function scrollAppToTop(smooth = false): void {
  const behavior: ScrollBehavior = smooth ? 'smooth' : 'auto'
  const el = document.querySelector<HTMLElement>('[data-app-scroll]')
  if (el) el.scrollTo({ top: 0, behavior })
  window.scrollTo({ top: 0, behavior })
}
