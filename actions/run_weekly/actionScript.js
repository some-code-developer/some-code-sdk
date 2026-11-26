const dayjs = require("dayjs");
const { setTimeout } = require("timers/promises");
actionParameters.ExecutionResult = SUCCESS;

function isChecked(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function calendarDay(date) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

function parseTime(value, name) {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59 || Number(match[3] || 0) > 59) throw new Error(`Invalid ${name}`);
  return [Number(match[1]), Number(match[2]), Number(match[3] || 0), 0];
}

function getNextExecution(now) {
  const startAt = new Date(actionParameters.startAt);
  if (!Number.isFinite(startAt.getTime())) throw new Error("Invalid start date time");
  const everyWeek = Number(actionParameters.everyWeek);
  if (!Number.isInteger(everyWeek) || everyWeek < 1 || everyWeek > 31) throw new Error("Every Week(S) must be an integer from 1 to 31");
  const weekdays = [
    actionParameters.mon,
    actionParameters.tue,
    actionParameters.wed,
    actionParameters.thu,
    actionParameters.fri,
    actionParameters.sat,
    actionParameters.sun,
  ].map(isChecked);
  if (!weekdays.some(Boolean)) throw new Error("Select at least one weekday");

  const repeatType = String(actionParameters.repeatType ?? "0");
  if (!["0", "1", "2"].includes(repeatType)) throw new Error("Invalid repeat type");
  let interval;
  let repeatStart;
  let repeatUntil;
  if (repeatType !== "0") {
    const repeatEvery = Number(actionParameters.repeatEvery);
    if (!Number.isSafeInteger(repeatEvery) || repeatEvery < 1) throw new Error("Repeat Every must be a positive integer");
    interval = repeatEvery * (repeatType === "1" ? 60000 : 3600000);
    if (!Number.isSafeInteger(interval)) throw new Error("Repeat interval is too large");
    repeatStart = parseTime(actionParameters.repeatStart, "repeat start time");
    repeatUntil = parseTime(actionParameters.repeatUntil, "repeat end time");
    const seconds = (time) => time[0] * 3600 + time[1] * 60 + time[2];
    if (seconds(repeatStart) > seconds(repeatUntil)) throw new Error("Repeat end time must not be before repeat start time");
  }

  let endDate;
  if (isChecked(actionParameters.useEndDate)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(actionParameters.endDate)) throw new Error("Invalid end date");
    endDate = new Date(`${actionParameters.endDate}T23:59:59.999`);
    if (!Number.isFinite(endDate.getTime()) || endDate.getDate() !== Number(actionParameters.endDate.slice(8))) throw new Error("Invalid end date");
  }

  // Schedule times have second precision; a run within the due second is on time.
  const earliest = new Date(Math.max(Math.floor(now.getTime() / 1000) * 1000, startAt.getTime()));
  // Compare calendar days so daylight saving changes do not shift the week interval.
  const anchorMonday = calendarDay(startAt) - ((startAt.getDay() + 6) % 7);
  const day = new Date(earliest);
  day.setHours(0, 0, 0, 0);
  // One full recurrence cycle plus a week covers every selected weekday.
  for (let offset = 0; offset <= everyWeek * 7 + 7; offset++) {
    if (endDate && day > endDate) break;
    const weekday = (day.getDay() + 6) % 7;
    const weeksSinceStart = Math.floor((calendarDay(day) - anchorMonday) / 7);
    if (weekdays[weekday] && weeksSinceStart % everyWeek === 0) {
      const candidate = new Date(day);
      candidate.setHours(startAt.getHours(), startAt.getMinutes(), startAt.getSeconds(), startAt.getMilliseconds());
      let windowEnd;
      if (interval) {
        const windowStart = new Date(day);
        windowStart.setHours(...repeatStart);
        windowEnd = new Date(day);
        windowEnd.setHours(...repeatUntil);
        const lowerBound = Math.max(earliest.getTime(), windowStart.getTime());
        const steps = Math.max(0, Math.ceil((lowerBound - candidate.getTime()) / interval));
        candidate.setTime(candidate.getTime() + steps * interval);
      }
      if (candidate >= earliest && (!windowEnd || candidate <= windowEnd) && (!endDate || candidate <= endDate)) return candidate;
    }
    day.setDate(day.getDate() + 1);
  }
  throw new Error("No execution available within the schedule and end date");
}

try {
  const startDateTime = getNextExecution(new Date());
  if (new Date() < startDateTime && !isChecked(actionParameters.wait))
    throw new Error(`Current time: ${dayjs().toISOString()} < Start Date Time: ${dayjs(startDateTime).toISOString()}`);
  if (new Date() < startDateTime) logger.info(`Waiting until: ${dayjs(startDateTime).toISOString()}`);
  while (new Date() < startDateTime) {
    const paused = typeof isPaused === "function" ? isPaused() : isPaused;
    if (paused) throw new Error("Execution aborted");
    await setTimeout(Math.min(1000, startDateTime.getTime() - Date.now()));
  }
  logger.info(`Current time: ${dayjs().toISOString()}`);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
