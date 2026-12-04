const SNOWFLAKES = 70;

function seeded(index: number, salt: number): number {
  const value = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export function HeadlightSnow() {
  return (
    <div className="holiday-beam" aria-hidden="true">
      <span className="holiday-beam-light" />
      <div className="holiday-beam-snow">
        {Array.from({ length: SNOWFLAKES }, (_, index) => {
          const size = 2.5 + seeded(index, 4) * 4;
          return (
            <span
              key={index}
              className="holiday-snowflake"
              style={{
                left: `${(seeded(index, 5) * 100).toFixed(2)}%`,
                width: `${size.toFixed(1)}px`,
                height: `${size.toFixed(1)}px`,
                animationDelay: `${(-seeded(index, 6) * 9).toFixed(2)}s`,
                animationDuration: `${(6 + seeded(index, 7) * 6).toFixed(2)}s`,
                opacity: (0.45 + seeded(index, 8) * 0.55).toFixed(2),
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

export function CandyStripe() {
  return <div className="holiday-candy" aria-hidden="true" />;
}
