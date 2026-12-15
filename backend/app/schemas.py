from typing import Literal, Union
from pydantic import BaseModel, Field, field_validator
from app.utils.ssrf_guard import validate_allowed_media_url


class CreativePreferences(BaseModel):
    aspectRatio: Literal[
        "auto", "1:1", "16:9", "9:16", "4:3", "3:2", "2:3", "21:9"
    ] = "auto"
    resolution: Literal["auto", "720p", "1080p", "2K", "4K"] = "auto"
    reviewBeforeGenerating: bool = False


class ChatRequest(BaseModel):
    prompt: str = Field(..., min_length=1, max_length=4000)
    conversationId: str | None = Field(default=None, min_length=1, max_length=200)
    imageUrl: str | None = None
    preferences: CreativePreferences | None = None

    @field_validator("prompt")
    @classmethod
    def strip_and_check_prompt(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Please enter a prompt before sending.")
        return cleaned

    @field_validator("imageUrl")
    @classmethod
    def validate_image_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        if validate_allowed_media_url(value) is None:
            raise ValueError(
                "Reference image URL must be a valid uploaded fal storage URL."
            )
        return value


class QuestionAnswerItem(BaseModel):
    question_id: str = Field(..., min_length=1)
    selected_option_ids: list[str]
    text: str | None = Field(default=None, max_length=1000)


class ClarificationAnswer(BaseModel):
    kind: Literal["answers"]
    answers: list[QuestionAnswerItem] = Field(..., min_length=1)


class ApprovalAnswer(BaseModel):
    kind: Literal["approval"]
    decision: Literal["approve", "reject"]


class AnswerRequest(BaseModel):
    responseId: str = Field(..., min_length=1, max_length=200)
    inputRequestId: str = Field(..., min_length=1, max_length=200)
    answer: Union[ClarificationAnswer, ApprovalAnswer]


class CancelRequest(BaseModel):
    responseId: str = Field(..., min_length=1, max_length=200)


class HealthResponse(BaseModel):
    status: str
    falConfigured: bool
    backend: str = "fastapi"


class ErrorDetail(BaseModel):
    code: str
    message: str
    retryable: bool


class ErrorEnvelope(BaseModel):
    error: ErrorDetail
