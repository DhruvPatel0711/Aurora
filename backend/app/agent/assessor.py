"""The Assessor: writes quiz questions and grades the learner's answers."""

from typing import Literal

from langchain_core.messages import HumanMessage, SystemMessage
from pydantic import BaseModel

from app.llm import complete_structured
from app.prompts import load_prompt


class Grade(BaseModel):
    verdict: Literal["correct", "partially_correct", "incorrect"]
    feedback: str
    misconception: str | None = None


async def grade_answer(question: str, key_points: list[str], answer: str) -> Grade:
    text, digest = load_prompt("assessor_grade")
    points = "\n".join(f"- {p}" for p in key_points)
    prompt = (
        f"Question: {question}\n\nKey points a good answer contains:\n{points}\n\n"
        f"Learner's answer:\n{answer}"
    )
    result, _, _ = await complete_structured(
        "assess",
        [SystemMessage(text), HumanMessage(prompt)],
        Grade,
        prompt_name="assessor_grade",
        prompt_hash=digest,
        agent="assessor",
    )
    return result
