import confetti from 'canvas-confetti';

export function fireWinnerConfetti() {
  const duration = 2800;
  const end = Date.now() + duration;
  const colors = ['#fbbf24', '#f59e0b', '#a855f7', '#22d3ee', '#fef3c7', '#f472b6'];

  confetti({
    particleCount: 95,
    spread: 90,
    origin: { y: 0.55 },
    colors,
    startVelocity: 45,
    scalar: 1.1,
  });

  const frame = () => {
    confetti({
      particleCount: 4,
      angle: 60,
      spread: 58,
      origin: { x: 0, y: 0.65 },
      colors,
    });
    confetti({
      particleCount: 4,
      angle: 120,
      spread: 58,
      origin: { x: 1, y: 0.65 },
      colors,
    });
    if (Date.now() < end) {
      requestAnimationFrame(frame);
    }
  };
  requestAnimationFrame(frame);
}

export function fireMiniBurst() {
  confetti({
    particleCount: 35,
    spread: 60,
    origin: { y: 0.6 },
    colors: ['#fbbf24', '#a855f7', '#22d3ee'],
  });
}
