/** Drops its oldest entries past `max`, a hundredth at a time. */
export class BoundedMap<K, V> extends Map<K, V> {
  constructor(private readonly max: number) {
    super();
  }

  override set(key: K, value: V): this {
    super.set(key, value);
    if (this.size > this.max) this.evict();
    return this;
  }

  private evict(): void {
    let excess = Math.ceil(this.max / 100);
    for (const key of this.keys()) {
      this.delete(key);
      if (--excess === 0) return;
    }
  }
}
