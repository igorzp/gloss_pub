import type { Meaning, Word } from '../types'
import { CHOOSE_OPTION_COUNT } from './constants'
import { shuffle } from './shuffle'

export function canChoose(words: Word[]): boolean {
  return words.length >= CHOOSE_OPTION_COUNT
}

export function chooseOptions(target: Meaning, words: Word[], rng: () => number): Word[] | null {
  if (!canChoose(words)) return null
  const correct = words.find((w) => w.id === target.wordId)
  if (!correct) return null

  const others = words.filter((w) => w.id !== correct.id)
  const pos = target.partOfSpeech
  const same = pos === null ? [] : others.filter((w) => w.meanings.some((m) => m.partOfSpeech === pos))
  const rest = pos === null ? others : others.filter((w) => !same.includes(w))

  const distractors = [...shuffle(same, rng), ...shuffle(rest, rng)].slice(0, CHOOSE_OPTION_COUNT - 1)
  return shuffle([correct, ...distractors], rng)
}
