import test from 'node:test'
import assert from 'node:assert/strict'
import { changeParts } from '../src/changeParts.js'

function expectParts(before, after, expected) {
  const actual = changeParts(before, after)
  assert.deepEqual(actual, expected)
  assert.equal(actual.prefix + actual.removed + actual.suffix, before ?? '')
  assert.equal(actual.prefix + actual.added + actual.suffix, after ?? '')
}

test('连续数值整体高亮：阿拉伯整数、中文数值、小数、千分位', () => {
  expectParts('今天到场30人', '今天到场40人', {
    prefix: '今天到场',
    removed: '30',
    added: '40',
    suffix: '人',
  })
  expectParts('一共三十页', '一共四十页', {
    prefix: '一共',
    removed: '三十',
    added: '四十',
    suffix: '页',
  })
  expectParts('均价120.5元', '均价120.8元', {
    prefix: '均价',
    removed: '120.5',
    added: '120.8',
    suffix: '元',
  })
  expectParts('预算3,000元', '预算4,000元', {
    prefix: '预算',
    removed: '3,000',
    added: '4,000',
    suffix: '元',
  })
  expectParts('共30人', '共300人', {
    prefix: '共',
    removed: '30',
    added: '300',
    suffix: '人',
  })
  expectParts('增长三点五倍', '增长三点八倍', {
    prefix: '增长',
    removed: '三点五',
    added: '三点八',
    suffix: '倍',
  })
})

test('标点、版本号与列表逗号不误合并', () => {
  expectParts('共120.5。', '共120.8。', {
    prefix: '共',
    removed: '120.5',
    added: '120.8',
    suffix: '。',
  })
  expectParts('下午三点开会', '下午四点开会', {
    prefix: '下午',
    removed: '三',
    added: '四',
    suffix: '点开会',
  })
  expectParts('版本v1.2.3上线', '版本v1.2.4上线', {
    prefix: '版本v1.2.',
    removed: '3',
    added: '4',
    suffix: '上线',
  })
  expectParts('第1,2,3项', '第1,2,4项', {
    prefix: '第1,2,',
    removed: '3',
    added: '4',
    suffix: '项',
  })
  expectParts('你好，世界！', '你好！世界！', {
    prefix: '你好',
    removed: '，',
    added: '！',
    suffix: '世界！',
  })
})

test('Emoji 代理对、肤色、ZWJ 与按键符完整不拆裂', () => {
  expectParts('开心😀！', '开心😂！', {
    prefix: '开心',
    removed: '😀',
    added: '😂',
    suffix: '！',
  })
  expectParts('点赞👍🏽谢谢', '点赞👍🏻谢谢', {
    prefix: '点赞',
    removed: '👍🏽',
    added: '👍🏻',
    suffix: '谢谢',
  })
  expectParts('团队👩‍💻出发', '团队👨‍💻出发', {
    prefix: '团队',
    removed: '👩‍💻',
    added: '👨‍💻',
    suffix: '出发',
  })
  expectParts('第1️⃣条', '第2️⃣条', {
    prefix: '第',
    removed: '1️⃣',
    added: '2️⃣',
    suffix: '条',
  })
})

test('相同串、空串、纯增删与重叠字符', () => {
  expectParts('原话未变30😀', '原话未变30😀', {
    prefix: '原话未变30😀',
    removed: '',
    added: '',
    suffix: '',
  })
  expectParts('', '新增30条', {
    prefix: '',
    removed: '',
    added: '新增30条',
    suffix: '',
  })
  expectParts('删除30条', '', {
    prefix: '',
    removed: '删除30条',
    added: '',
    suffix: '',
  })
  expectParts('哈哈', '哈哈哈', {
    prefix: '哈哈',
    removed: '',
    added: '哈',
    suffix: '',
  })
  expectParts('哈哈哈', '哈哈', {
    prefix: '哈哈',
    removed: '哈',
    added: '',
    suffix: '',
  })
  expectParts('“好的”', '“好的好的”', {
    prefix: '“好的',
    removed: '',
    added: '好的',
    suffix: '”',
  })
})
