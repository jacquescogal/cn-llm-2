import json
import os
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv

load_dotenv()


def evaluate_open_meaning(sentence: str, user_answer: str) -> Dict[str, Any]:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY is required for open-ended evaluation.")

    try:
        from openai import OpenAI
    except ImportError as exc:
        raise RuntimeError("Missing dependency: pip install openai") from exc

    client = OpenAI()
    model = os.getenv("OPENAI_EVAL_MODEL", "gpt-4.1-mini")

    system_prompt = (
        "You evaluate a learner's English understanding of a Chinese sentence. "
        "Be lenient with synonyms and minor misspellings but require the core meaning to be correct. "
        "Return JSON only."
    )
    user_prompt = (
        "Evaluate whether the user's English response correctly captures the meaning of the sentence.\n"
        "Also provide the most accurate English translation of the sentence.\n"
        "Provide feedback that explains what was correct and what was missing or off.\n"
        "Return JSON: {\"correct\": true|false, \"feedback\": \"short\", \"translation\": \"...\"}\n"
        "English only. Be lenient with synonyms and minor misspellings. Keep feedback to 1-2 sentences.\n"
        f"Sentence: {sentence}\n"
        f"User response: {user_answer}"
    )

    response = client.chat.completions.create(
        model=model,
        temperature=0,
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        response_format={"type": "json_object"},
    )
    content = response.choices[0].message.content or "{}"
    try:
        payload = json.loads(content)
    except json.JSONDecodeError:
        payload = {
            "correct": False,
            "feedback": "Invalid model response.",
            "translation": "",
        }
    return payload


def chat_about_word(
    word: Dict[str, Any],
    children: Optional[List[Dict[str, Any]]],
    messages: List[Dict[str, str]],
) -> str:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY is required for chat.")

    try:
        from openai import OpenAI
    except ImportError as exc:
        raise RuntimeError("Missing dependency: pip install openai") from exc

    client = OpenAI()
    model = os.getenv("OPENAI_CHAT_MODEL", "gpt-4.1-mini")

    components = ""
    if children:
        parts = [
            f"- {child['hanzi']} ({child['pinyin']}): {child['meaning']}"
            for child in children
        ]
        components = "\nComponents:\n" + "\n".join(parts)

    system_prompt = (
        "You are a friendly Chinese tutor. Answer user questions about the word below. "
        "Be concise, clear, and practical. Use English, but you may include hanzi or pinyin. "
        "If the user asks for examples, give 1-2 short example sentences.\n\n"
        f"Word: {word['hanzi']} ({word['pinyin']}) - {word['meaning']}\n"
        f"HSK level: {word['hsk_level']}\n"
        f"Compound: {'yes' if word['is_compound'] else 'no'}"
        f"{components}"
    )

    response = client.chat.completions.create(
        model=model,
        temperature=0.3,
        messages=[{"role": "system", "content": system_prompt}, *messages],
    )
    return (response.choices[0].message.content or "").strip()


def chat_about_question(
    question: Dict[str, Any],
    words: List[Dict[str, Any]],
    messages: List[Dict[str, str]],
) -> str:
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise RuntimeError("OPENAI_API_KEY is required for chat.")

    try:
        from openai import OpenAI
    except ImportError as exc:
        raise RuntimeError("Missing dependency: pip install openai") from exc

    client = OpenAI()
    model = os.getenv("OPENAI_CHAT_MODEL", "gpt-4.1-mini")

    word_lines = [
        f"- {word['hanzi']} ({word['pinyin']}): {word['meaning']}"
        for word in words
    ]
    words_block = "\n".join(word_lines) if word_lines else "None"

    system_prompt = (
        "You are a helpful Chinese tutor. Answer questions about the quiz card below. "
        "Use English with short explanations. If asked for examples, give 1-2 simple sentences.\n\n"
        f"Question type: {question['type']}\n"
        f"Ability focus: {question['ability_focus']}\n"
        f"Prompt: {question['prompt']}\n"
        f"Options: {question.get('options')}\n"
        f"Correct answer: {question['answer']}\n"
        f"Related words:\n{words_block}"
    )

    response = client.chat.completions.create(
        model=model,
        temperature=0.3,
        messages=[{"role": "system", "content": system_prompt}, *messages],
    )
    return (response.choices[0].message.content or "").strip()
