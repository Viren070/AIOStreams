export function isSafariBrowser(userAgent: string): boolean {
  return (
    /Version\/[\d.]+.*Safari\//.test(userAgent) &&
    /(?:Macintosh|iPhone|iPad|iPod)/.test(userAgent) &&
    !/Chrome\/|CriOS\/|FxiOS\/|EdgiOS\/|Edg\/|OPR\/|Android|AppleTV|tvOS/.test(
      userAgent
    )
  );
}
