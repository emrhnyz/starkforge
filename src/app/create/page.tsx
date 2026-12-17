import { AppHeader } from "@/components/AppHeader";
import { CreateStudio } from "@/components/CreateStudio";

export default function CreatePage() {
  return (
    <>
      <AppHeader active="create" />
      <CreateStudio live={process.env.NODE_ENV === "development" && process.env.MOCK_AI === "0"} />
    </>
  );
}
