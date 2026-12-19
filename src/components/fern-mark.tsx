type FernMarkProps = {
  size?: number;
  className?: string;
};

export function FernMark({ size = 22, className }: FernMarkProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      height={size}
      viewBox="0 0 32 32"
      width={size}
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d="M10 26C11 18 15 11 22 5" stroke="currentColor" strokeLinecap="round" strokeWidth="2.2" />
      <g fill="currentColor">
        <path d="M12.4 19.3C8.8 19.9 6.4 18 6.1 14.7C9 14.8 11.3 16.5 12.4 19.3Z" />
        <path d="M12.7 18.5C16.2 19.9 19.5 18.5 21.1 15.3C17.7 14.8 14.9 15.9 12.7 18.5Z" />
        <path d="M15.6 12.8C12 13 10.1 10.7 9.8 8.3C12.8 8.4 14.8 10.3 15.6 12.8Z" />
        <path d="M16 12.2C19.2 13.1 21.6 11.6 22.8 9.1C20.1 8.8 17.6 9.8 16 12.2Z" />
        <path d="M19.2 8.2C17.7 6.5 17.7 4.5 18.5 2.8C20.5 4.2 20.7 6.2 19.2 8.2Z" />
      </g>
    </svg>
  );
}
