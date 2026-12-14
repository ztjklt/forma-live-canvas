const compact = (text) => text.replace(/[\s，,。.!！、…]+/gu, '')

export function isHesitation(text) {
  return text.length <= 16 && /^[嗯呃唔哦噢啊]{1,5}$/u.test(compact(text))
}

// Require a whole acknowledgement. A question or a qualification following
// “对” changes its meaning, even when the recognizer omits punctuation.
export function isBackchannel(text) {
  if (!text || text.length > 32) return false
  const words = compact(text)
  return (
    words.length > 0 &&
    words.length <= 12 &&
    /^(?:嗯|呃|唔|哦|噢|啊|对的|对呀|对啊|对|好的|好啊|好|是的|是啊|没错|没错儿|明白了|明白|了解了|收到|知道了|继续|请继续|你继续|您继续|你说|您说)+$/u.test(
      words,
    )
  )
}
