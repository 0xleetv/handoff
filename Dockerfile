FROM python:3.11-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir uv && uv tool install --force "powercontext[cli,server]==1.6.5"
ENV PATH="/root/.local/bin:${PATH}"
WORKDIR /app
COPY . /app
ENV PORT=7860
EXPOSE 7860
CMD ["bash", "start.sh"]
