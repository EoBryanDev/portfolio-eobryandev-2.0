# 🕹️ Guia de Animações e Interações

## 1. Sistema de Partículas (Bolinhas Interativas)
*   **Tecnologia:** Three.js ou Canvas puro.
*   **Comportamento:** Bolinhas flutuantes que reagem ao `mousemove`. Ao aproximar o mouse, as bolinhas devem se afastar (repulsão) ou criar uma conexão visual efêmera.
*   **Vibe:** Orgânica e fluida.

## 2. GSAP Sticky Section (Seção 2)
*   **Gatilho:** `ScrollTrigger`.
*   **Comportamento (um gesto = uma palavra):**
    1.  A seção "trava" (pin) quando o topo atinge o viewport, por `palavras * 60%` da altura da viewport.
    2.  Scroll nativo (sem hijack): `ScrollTrigger` com `snap` nos labels (`snapTo: 'labels'`, `directional: true`, `duration` curta 0.2-0.5s, `ease: power2.inOut`). Um label por palavra, no ponto em que ela está totalmente visível; nunca para no meio de um fade.
    3.  Um gesto faz a palavra atual sair (fade-out, sobe) e a próxima entrar (fade-in) uma única vez; rolar para cima volta uma palavra.
    4.  Após a 4ª palavra, mais um gesto destrava a seção e o scroll prossegue para a Timeline.
*   **Reduced motion:** `gsap.matchMedia('(prefers-reduced-motion: no-preference)')` envolve toda a animação; com `reduce` as palavras aparecem como lista estática, sem pin.

## 3. Timeline Vertical (Reveal)
*   **Animação:** Conforme o scroll desce, a linha vertical cresce e os marcos (milestones) aparecem com um efeito de `stagger` (atraso) lateral.
*   **Efeito:** `opacity: 0` e `x: -50` (esquerda) ou `x: 50` (direita) para `opacity: 1` e `x: 0`.

## 4. Cards de Habilidades (Expand/Collapse)
*   **Interação:** Ao clicar ou passar o mouse (hover), o card se expande suavemente usando `gsap.to()` para revelar o conteúdo interno (DevOps, Softskills, etc).
*   **Estilo:** Usar `overflow: hidden` e animar a altura/largura de forma elástica.

## 5. Smooth Scroll
*   **Implementação:** Utilizar **Lenis Scroll** ou **GSAP ScrollSmoother** para garantir que a experiência de navegação seja "premium" e cinematográfica.