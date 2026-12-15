// Review navigation only. These positions have no effect on engine decisions.
export function reviewChapters(start, end) {
  const chapters = [
    [0, '讲述开始'],
    [603000, '回到挑战周'],
    [627571, '楼梯案例 · 暂缓归属'],
    [642700, '听总结与观察建议'],
    [675000, '历史画布修正'],
    [750000, '数字对照'],
    [940300, '收尾等待'],
  ].filter(([t]) => t >= start && t < end)
  return (
    ';FFMETADATA1\n' +
    chapters
      .map(([t, title], i) =>
        [
          '[CHAPTER]',
          'TIMEBASE=1/1000',
          'START=' + (t - start),
          'END=' + ((chapters[i + 1]?.[0] ?? end) - start),
          'title=' + title,
          '',
        ].join('\n'),
      )
      .join('')
  )
}
