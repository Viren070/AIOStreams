export function isRemuxBrowser(userAgent: string): boolean {
  if (/iPhone/.test(userAgent) && /AppleWebKit\//.test(userAgent)) return true;
  return (
    /Version\/[\d.]+.*Safari\//.test(userAgent) &&
    /(?:Macintosh|iPhone|iPad|iPod)/.test(userAgent) &&
    !/Chrome\/|CriOS\/|FxiOS\/|EdgiOS\/|Edg\/|OPR\/|Android|AppleTV|tvOS/.test(
      userAgent
    )
  );
}
