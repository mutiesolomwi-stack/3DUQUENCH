import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Renders Eduquench's true alpha-transparent cap-and-nib PNG marks
 * tailored for light and dark themes with zero box background or clipping.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 32, className = '' }) => {
  const srcLight = size >= 96 ? '/favicon-light.png' : '/icon-192.png';
  const srcDark = size >= 96 ? '/favicon-dark.png' : '/icon-192-dark.png';

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-visible ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src={srcLight}
        alt="Eduquench"
        width={size}
        height={size}
        className="block h-full w-full object-contain dark:hidden"
        draggable={false}
      />
      <img
        src={srcDark}
        alt="Eduquench"
        width={size}
        height={size}
        className="hidden h-full w-full object-contain dark:block"
        draggable={false}
      />
    </span>
  );
};
