# 🕹️ Guia de Animações e Interações

## 1. Sistema de Partículas (Bolinhas Interativas)
*   **Tecnologia:** Three.js ou Canvas puro.
*   **Comportamento:** Bolinhas flutuantes que reagem ao `mousemove`. Ao aproximar o mouse, as bolinhas devem se afastar (repulsão) ou criar uma conexão visual efêmera.
*   **Vibe:** Orgânica e fluida.

## 2. GSAP Sticky Section (Seção 2)
*   **Gatilho:** `ScrollTrigger`.
*   **Comportamento (um gesto = uma palavra, D-360-1 variante Observer):**
    1.  A seção "trava" (pin) quando o topo atinge o viewport (`ScrollTrigger` com `pin`, sem `scrub`, comprimento fixo de 100px).
    2.  Enquanto travada, um `Observer` (`gsap/Observer`) trata o input: um gesto (roda do mouse, swipe de toque acima de 40px, ArrowDown/ArrowUp/PageDown/PageUp/Espaço) avança exatamente uma palavra com um tween temporizado (~0.6s: sai 0.3s, entra 0.3s).
    3.  Durante o tween o input é ignorado (lock, mais 0.15s de cooldown), então um fling nunca pula palavra.
    4.  Na 1a palavra, um gesto para cima, e na 4a, um gesto para baixo, devolvem o scroll ao navegador (`Observer` desabilitado, posição ajustada 1px para fora do range do pin, sem salto). Fora do range nada é interceptado; sem armadilha de foco.
    5.  Toque: `touch-action: none` na seção só enquanto o Observer está ativo; o swipe é lido por pointer events.
*   **Scroll real (EOB-371):** o pin dura ~1 viewport (`end` função, `invalidateOnRefresh`), não 100px: rodas/trackpads reais e smooth scroll movem o scroll muito mais que um evento instantâneo e pulavam o range, então o Observer nunca assumia. Entrando por cima ou por baixo com overshoot de até 1 viewport **durante input nativo recente** (wheel/touch/teclas, janela 600ms), o scroll é preso ao pin e o Observer engaja; Home/End (e âncoras sem input) continuam nativos (Home/End suprimem o engage por 1.5s). Estado das palavras determinístico: derivado só de `index` (`place()`), reaplicado ao engajar e em `ScrollTrigger refresh`; antes de cada passo os tweens em curso são mortos (`stopRunning`), então reentrar no meio de um tween ou alternar rápido não deixa palavras empilhadas.
*   **Reduced motion:** `gsap.matchMedia('(prefers-reduced-motion: no-preference)')` envolve pin, Observer e estilos inline; com `reduce` as palavras aparecem como lista estática (`ul`), sem pin e sem opacity/transform inline (classes `motion-reduce:` do Tailwind).

## 3. Timeline Vertical (Reveal)
*   **Animação:** Conforme o scroll desce, a linha vertical cresce e os marcos (milestones) aparecem com um efeito de `stagger` (atraso) lateral.
*   **Efeito:** `opacity: 0` e `x: -50` (esquerda) ou `x: 50` (direita) para `opacity: 1` e `x: 0`.

## 4. Cards de Habilidades (Expand/Collapse)
*   **Interação:** Ao clicar ou passar o mouse (hover), o card se expande suavemente usando `gsap.to()` para revelar o conteúdo interno (DevOps, Softskills, etc).
*   **Estilo:** Usar `overflow: hidden` e animar a altura/largura de forma elástica.

## 5. Smooth Scroll
*   **Implementação:** Utilizar **Lenis Scroll** ou **GSAP ScrollSmoother** para garantir que a experiência de navegação seja "premium" e cinematográfica.