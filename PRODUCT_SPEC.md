# Gloss — Product Spec

> A personal vocabulary app for learning English words through descriptions, not bare translations.
> Single user, private, free to run. Works on iPhone (Home Screen web app) and in a browser on Mac, with words synced across devices.

---

## 1. Goals

- Add English words with **descriptions in English**, with optional inline translation hints and examples.
- Learn them through **progressively harder modes**: recognize → recall by typing.
- Let the app decide **what to study each day** using automatic progression and spaced repetition, so new words keep flowing in as old ones are learned.
- Keep it **simple**: no groups, no tags, no social features.

### Non-goals (v1)

- Multiple users or sharing.
- Tags, folders or manual groups.
- Offline mode (an internet connection is needed to load and save).
- Images or audio recordings.

---

## 2. Core concepts

### Word and meaning

- A **word** is the English spelling, e.g. `bank`.
- A word has **one or more meanings**. Each meaning has its own description, examples and progress.
- **The meaning is the learning unit.** Stages, scheduling and statistics are tracked per meaning, not per word.

Example:

> **bank**
> 1. *(noun)* the land along the side of a river [берег]
>    — We had a picnic on the bank.
> 2. *(noun)* an organization that keeps and lends money [банк]
>    — I need to go to the bank.

### Stages

Each meaning moves through four stages automatically:

```
New → Learning → Review → Known
```

| Stage | Meaning |
|---|---|
| **New** | Added, not being studied yet. Waits in the queue. |
| **Learning** | Actively studied in the daily session until it graduates. |
| **Review** | Graduated. Comes back at growing intervals to check recall. |
| **Known** | Passed the longest review. Checked occasionally. |

---

## 3. Adding and editing words

### Fields

Per **word**:
- **Word** (required): the English spelling.

Per **meaning**:
- **Part of speech** (optional): noun, verb, adjective, adverb, phrase, other.
- **Description** (required): an English explanation. It may include inline translation hints in square brackets (see below).
- **Examples** (optional): one example sentence per line.
- **Also accept** (optional): other forms that count as correct when typing, e.g. `reluctantly`, `ran, run`.

A **"+ Add another meaning"** button adds another meaning block.

### Inline translation hints: `[...]`

- Text in square brackets in a description is a **translation hint**, e.g. `unwilling and hesitant [неохочий] to do something`.
- A description may contain several hints.
- Where hints are shown:
  - **Flashcards and the word list:** visible.
  - **Choose and Write prompts:** hidden behind a tappable "translation" hint.

### Examples and blanking

- On the prompt side, examples are shown with the word **blanked out**: `She was ______ to leave the party early.`
- Blanking replaces whole-word, case-insensitive matches of the word **and** its "also accept" forms.
- For irregular forms that aren't blanked automatically (e.g. `went` for `go`), add them to **Also accept**.

### Rules

- **Duplicate word:** if the typed word already exists, the app offers to add a new meaning to it instead of creating a duplicate.
- **Editing** a meaning's text never resets its progress.
- **Deleting** a meaning or a whole word asks for confirmation and removes its history.

---

## 4. Learning modes

| Mode | You see | You do |
|---|---|---|
| **Flashcards** | Description and examples (word blanked) | Flip to see the word, then mark **Knew it** or **Didn't** |
| **Choose** (level 1) | The card's prompt (see below) | Pick the word from 4 options |
| **Write** (level 2) | The card's prompt (see below) | Type the word |

Every card has a **🔊 button** that pronounces the word with the device's built-in voice. Choose and Write show it only after you answer, so it doesn't give the word away.

### Prompt

With **Vary the card prompt** on (the default), each Choose and Write card shows **one** eligible prompt:

| Prompt | Available when | The card shows |
|---|---|---|
| **Description** | always | the description and all examples, as with the setting off |
| **Example** | the meaning has an example the word can be blanked in | that one example, word blanked |
| **Translation** | the description has a translation hint | only the translation hint(s) |

- In a daily session, skip the type shown on the last daily answer for this meaning if another type is available. This works across devices and changes between Choose and Write. Wrong and hinted answers also record the type. An unanswered card leaves no history.
- Pick uniformly among the remaining types, however many examples there are. With no known history or in free practice, pick from all eligible types. An “Another word” retry keeps the same prompt.
- An example is never used as a prompt if it would still show the word: the word can't be blanked in it (an irregular form not listed in **Also accept**), or a form is left inside a longer word ("Reluctantly", "running", or "looks after" for *look after*).
- A translation is never used as a prompt if another word in your list has the same translation hint, or if a hint is the word itself.
- A correct answer counts the same with every prompt. A translation-only card counts too: the translation is the prompt, not a hint.
- On a translation-only Write card, the translation hint isn't offered, so there are 2 hints.
- A card asked again at the end of a session gets an independent pick and leaves daily history unchanged.
- Flashcards always show the full card.

With the setting off, every Choose and Write card shows the description and all examples. Daily answers record the description type.

### Answer feedback

After a Choose or Write answer in a daily session or free practice, show the word and the current meaning’s full description, including translations, on the back. Reading the back never counts as using a hint.

- For an example prompt, show that exact sentence with its original wording and capitalization. Otherwise show the first saved example, if any.
- For Almost and Wrong, also show the submitted text or chosen word. Omit this line when the learner gives up.
- Follow the final grade when the server responds. An “Another word” retry returns to the prompt without feedback.

### Flashcards

- Used to **introduce** a meaning the first time it enters Learning, and in free practice.
- Self-graded, so it **never counts toward progression**.

### Choose

- The 4 options are always **4 different words** from your list: the correct one plus 3 distractors.
- Distractors prefer the same part of speech when possible.
- If the list has fewer than 4 different words, Write mode is used instead.

### Write

**Answer checking**
- Case-insensitive; leading and trailing spaces ignored; repeated spaces collapsed.
- Curly and straight apostrophes are treated as the same.
- A leading `to ` is ignored for verbs (`to abandon` = `abandon`).
- Any **Also accept** form counts as correct.

**Results**

| Result | When | Effect |
|---|---|---|
| ✅ **Correct** | Exact match after normalization | Counts as correct |
| 🟡 **Almost** | One typo (one letter added, missing, changed or swapped) in a word of 4+ letters | Shows the correct spelling. Doesn't count as correct or wrong. |
| 🔁 **Another word** | The answer is a *different* word from your list | "That's another word from your list. Which one is it?" Try again, no penalty. |
| ❌ **Wrong** | Anything else | Shows the answer. Counts as wrong. |

**Hints** (revealed one at a time):
1. First letter.
2. Word length (`r _ _ _ _ _ _ _ _`).
3. Translation hint (if the description has one).

Using any hint means a correct answer **doesn't count** toward progression, but it also isn't counted as wrong.

---

## 5. Progression

### Learning → Review (graduation)

A meaning in Learning goes through two levels:

1. **Level 1 (Choose):** needs **2 correct** answers.
2. **Level 2 (Write):** needs **2 correct** answers.

Rules:
- **At most one counted correct answer per meaning per day**, so graduating takes at least 4 different days.
- A **wrong** answer resets the correct-count of the **current level** to 0. It never drops back a level.

### Review and Known (spaced repetition)

- Review always uses **Write** mode.
- Review steps: **1 → 3 → 7 → 14 → 30 days**, counted from the date of the last correct review.
- **Correct:** move to the next step. Passing the 30-day step makes the meaning **Known**.
- **Known** meanings come back every **90 days**.
- **Almost / answered with hints:** stays at the same step and is due again tomorrow.
- **Wrong** (in Review or Known): back to **Learning, level 2 (Write)**, with the count reset.

### The Learning queue

- At most **15 meanings** are in Learning at once (adjustable in settings).
- When a slot frees up, the oldest **New** meaning moves in, in the order added.
- In the word list you can mark any New meaning as **"Learn next"** to put it at the front of the queue.

---

## 6. Daily session ("Today")

The main screen. One tap starts the session.

**Contents, in order:**
1. **Reviews due today** (Review and Known), up to **30**. Any extra carry over to the next day.
2. **Learning meanings**, up to **10** (adjustable in settings):
   - A meaning **just moved in from New** is first shown as a flashcard, then asked in Choose.
   - Level 1 → **Choose**, level 2 → **Write**.

**Rules**
- Each meaning is asked **once** per session for progression.
- Wrong answers are **asked again at the end** of the session for practice. This doesn't count.
- With **Shuffle the daily session** on (the default), the cards above come in random order, reviews and learning mixed. With it off, reviews come first, in the order listed above. The same meanings are picked either way.
- Two meanings of the **same word** are never shown back-to-back.
- After answering a word with several meanings, the card notes e.g. *"bank: 1 of 2 meanings"*.
- A day runs from local midnight to midnight.

**End of session:** a summary showing correct and wrong counts, which meanings graduated or moved up, and the current streak.

---

## 7. Free practice

Practice any time, just for fun.

- **Scope:** all meanings, a single stage (Learning / Review / Known), most-missed, or recently added.
- **Mode:** Flashcards, Choose, or Write.
- **Doesn't affect anything:** no progression, no scheduling and no statistics.

---

## 8. Word list

- Alphabetical list of words with **search** by word or description.
- Each word expands to show its meanings, each with:
  - a **stage badge** (New / Learning L1 / Learning L2 / Review / Known),
  - correct and wrong counts,
  - next review date (for Review and Known).
- Actions: add word, edit, add meaning, delete, **Learn next** (for New meanings).

---

## 9. Statistics

Based **only on daily-session answers**.

- **Streak:** consecutive days with a completed daily session.
- **Meanings per stage:** New / Learning / Review / Known.
- **Most-missed:** meanings with the most wrong answers.
- **Per meaning:** correct and wrong counts, and the date first studied and graduated.

---

## 10. Settings

- Daily new / learning count (default **10**).
- Learning queue size (default **15**).
- **Shuffle the daily session** (default on), see §6.
- **Vary the card prompt** (default on), see §4.
- Pronunciation voice (from the device's available English voices).

---

## 11. Command-line tool

A `gloss` command on the owner's laptop, for adding many words found in one article. An AI agent with a shell can run it as well.

- `gloss check <words…>` says which words are already in the list. Matching ignores case and extra spaces, like the duplicate check.
- `gloss add` adds one word from arguments, or up to 50 from JSON, each with one meaning. They start as New and join the Learning queue like words added in the app.
- Words already in the list are skipped and reported, never changed. Adding a meaning to an existing word stays in the app.
- It works against the deployed app through a Cloudflare Access service token that can only check and add (ARCHITECTURE_SPEC §8.2).

---

## 12. Later (not in v1)

- Bulk import (paste a list of words).
- Offline mode with sync when back online.
- Data export (download the database).
- Reverse cards (word → recall the description).
