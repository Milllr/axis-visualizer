export interface Spring {
  at: number;
  speed: number;
  to: number;
}

export const rest = (at: number): Spring => ({ at, speed: 0, to: at });

export const follow = (spring: Spring, seconds: number, quickness: number, close: number): boolean => {
  const off = spring.at - spring.to;
  const push = spring.speed + quickness * off;
  const fade = Math.exp(-quickness * seconds);
  spring.at = spring.to + (off + push * seconds) * fade;
  spring.speed = (spring.speed - quickness * push * seconds) * fade;
  if (Math.abs(spring.at - spring.to) > close || Math.abs(spring.speed) > close * quickness) return true;
  spring.at = spring.to;
  spring.speed = 0;
  return false;
};
